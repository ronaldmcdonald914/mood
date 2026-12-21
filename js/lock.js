// PIN-Sperre: 4-stellige PIN, nur als Hash auf dem Gerät gespeichert.
// Modi: unlock (entsperren) · set1/set2 (neue PIN, zweimal) · verify (vor Ändern/Ausschalten)

import { KEYS, VERSION } from './config.js?v=20261221-17';
import { hashPin, randomB64 } from './crypto.js?v=20261221-17';
import { flush } from './draft.js?v=20261221-17';
import { hooks } from './hooks.js?v=20261221-17';
import { $, local } from './util.js?v=20261221-17';

export const lock = { rec: null, mode: null };
try { lock.rec = JSON.parse(local(KEYS.pin) || 'null'); } catch (e) { lock.rec = null; }

let buf = '', first = '', fails = 0, waitUntil = 0, after = null, wipeArm = false;

// Der Rest der App ist während der Sperre ausgeblendet; danach geht es an derselben Stelle weiter
let scroll = null;

export function showLock(mode, then) {
  if (!scroll) { scroll = { page: scrollY, sheet: $('#sheet').scrollTop }; }
  lock.mode = mode; buf = ''; after = then || null; wipeArm = false;
  $('#lfbox').hidden = true;
  document.body.classList.add('locked');
  $('#lock').hidden = false;
  scrollTo(0, 0);
  paint();
}
export function hideLock() {
  $('#lock').hidden = true; lock.mode = null; buf = '';
  document.body.classList.remove('locked');
  if (scroll) { scrollTo(0, scroll.page); $('#sheet').scrollTop = scroll.sheet; scroll = null; }
}
export function lockNow() { if (lock.rec && lock.mode !== 'unlock') { flush(); showLock('unlock'); } }
export const pinAsked = () => !!local(KEYS.pinAsked);
export function disablePin() { lock.rec = null; local(KEYS.pin, null); }

function paint(msg) {
  $('#lt').textContent = { unlock: 'PIN eingeben', set1: 'Neue PIN festlegen', set2: 'PIN wiederholen', verify: 'Aktuelle PIN eingeben' }[lock.mode] || '';
  $('#lm').textContent = msg || (Date.now() < waitUntil ? 'Zu viele Versuche. Warte kurz.' : '');
  $('#ld').innerHTML = [0, 1, 2, 3].map((i) => `<i class="${i < buf.length ? 'f' : ''}"></i>`).join('');
  $('#lver').textContent = 'Version ' + VERSION;
  const skip = $('#lskip');
  skip.hidden = lock.mode === 'unlock';
  skip.textContent = (lock.mode === 'set1' || lock.mode === 'set2') && !lock.rec && !after ? 'Später' : 'Abbrechen';
  $('#lforgot').hidden = lock.mode !== 'unlock';
}
function shake() { const d = $('#ld'); d.classList.remove('sh'); void d.offsetWidth; d.classList.add('sh'); }

export async function digit(x) {
  if (!lock.mode || Date.now() < waitUntil || buf.length >= 4) return;
  buf += x; paint();
  if (buf.length < 4) return;
  const p = buf;
  await new Promise((r) => setTimeout(r, 140)); // vierten Punkt kurz zeigen
  if (lock.mode === 'set1') { first = p; lock.mode = 'set2'; buf = ''; paint(); return; }
  if (lock.mode === 'set2') {
    if (p !== first) { lock.mode = 'set1'; buf = ''; shake(); paint('Die PINs waren nicht gleich. Bitte nochmal.'); return; }
    const salt = randomB64(12);
    lock.rec = { salt, hash: await hashPin(p, salt) };
    local(KEYS.pin, JSON.stringify(lock.rec)); local(KEYS.pinAsked, '1');
    const a = after; hideLock(); a && a('set'); return;
  }
  const ok = !!lock.rec && (await hashPin(p, lock.rec.salt)) === lock.rec.hash;
  if (ok) { fails = 0; const a = after; hideLock(); a && a('ok'); return; }
  fails++; buf = ''; shake();
  if (fails >= 5) { fails = 0; waitUntil = Date.now() + 30000; paint('Zu viele Versuche. Warte 30 Sekunden.'); setTimeout(() => { if (lock.mode) paint(); }, 30100); }
  else paint('Falsche PIN');
}
export function backspace() { if (lock.mode && buf) { buf = buf.slice(0, -1); paint(); } }

// Klicks auf dem Sperrbildschirm. Gibt true zurück, wenn der Klick hierher gehörte.
export function handleLockClick(b) {
  const a = b.dataset.act;
  if (b.dataset.pin != null) { digit(b.dataset.pin); return true; }
  if (a === 'pdel') { backspace(); return true; }
  if (a === 'lskip') { if (!lock.rec) local(KEYS.pinAsked, '1'); hideLock(); hooks.refresh(); return true; }
  if (a === 'lforgot') { $('#lfbox').hidden = false; b.hidden = true; return true; }
  if (a === 'lwipe') {
    if (!wipeArm) { wipeArm = true; b.textContent = 'Wirklich alles löschen?'; return true; }
    // Alles vom Gerät entfernen, auch die Verbindung zum Online-Speicher.
    // Sonst kämen die Einträge ohne Passwort zurück und die PIN wäre wirkungslos.
    for (const k of Object.values(KEYS)) local(k, null);
    location.reload();
    return true;
  }
  return false;
}
