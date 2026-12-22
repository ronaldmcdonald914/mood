// Kleine Hilfsfunktionen.

import { ALONE } from './config.js?v=20261222-15';

export const $ = (sel) => document.querySelector(sel);

// ---------- Datum (immer lokale Zeit, Format JJJJ-MM-TT) ----------
export const pad = (n) => String(n).padStart(2, '0');
export const key = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const parse = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (k, n) => { const d = parse(k); d.setDate(d.getDate() + n); return key(d); };
export const today = () => key(new Date());
export const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
export const fLong = (k) => parse(k).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
export const fShort = (k) => parse(k).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

// ---------- Text ----------
// Alles, was Nutzer eintippen, läuft vor dem Einbau in HTML durch esc().
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const num = (v, d = 1) => v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
export const hours = (h) => num(h, h % 1 ? 1 : 0) + ' h';

// ---------- Daten ----------
export const copy = (o) => JSON.parse(JSON.stringify(o));
// JSON mit sortierten Schlüsseln, um zwei Datenstände zu vergleichen
export const stable = (o) => Array.isArray(o) ? '[' + o.map(stable).join(',') + ']'
  : o && typeof o === 'object' ? '{' + Object.keys(o).sort().map((k) => JSON.stringify(k) + ':' + stable(o[k])).join(',') + '}'
  : JSON.stringify(o);
// 'Lena, Max' -> ['Lena', 'Max']; "allein" in jeder Schreibweise wird zu ALONE
export const splitNames = (v) => String(v).split(',').map((x) => x.trim()).filter(Boolean).map((x) => /^alleine?$/i.test(x) ? ALONE : x);

// ---------- Browser ----------
export function local(keyName, value) {
  // localStorage, ohne dass ein gesperrter Speicher (privater Modus) die App abstürzen lässt
  try {
    if (value === undefined) return localStorage.getItem(keyName);
    if (value === null) localStorage.removeItem(keyName);
    else localStorage.setItem(keyName, value);
  } catch (e) { return null; }
  return value;
}
export function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
// Knopf als an oder aus zeigen
export function setOn(b, on) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
// Wert in einer Liste an- oder ausschalten, samt Knopf
export function toggleIn(arr, v, b) { const i = arr.indexOf(v); i < 0 ? arr.push(v) : arr.splice(i, 1); setOn(b, i < 0); }
export const keepScroll = (fn) => { const y = scrollY; fn(); scrollTo(0, y); };
