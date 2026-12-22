// Verschlüsselung der Online-Einträge (Ende zu Ende): Firebase bekommt nur Unlesbares.
//
// Ein zufälliger Datenschlüssel verschlüsselt alle Dokumente (AES-GCM). Er liegt auf angemeldeten
// Geräten und, selbst verschlüsselt ("eingepackt"), online im Dokument KEY_ID:
//   { v: 1, kid, pw: [Päckchen], code: Päckchen }     Päckchen = { s: Salz, n: Runden, iv, ct }
// pw lässt sich mit dem Passwort öffnen, code mit dem Ersatzcode. kid ist der Name des Datenschlüssels.
//
// Ein verschlüsseltes Dokument heißt 'e-…' (aus dem Schlüssel berechnet, verrät weder Datum noch Namen).
// Sein Feld json: { v: 1, kid, iv, ct }, darin verschlüsselt { k: Schlüssel, u: updated, d: gelöscht, x: Inhalt }.
// Die offenen Felder updated und deleted bleiben 0 und false. Alte App-Versionen überspringen solche Dokumente.

import { b64, ub64 } from './crypto.js?v=20261222-18';

export const KEY_ID = 'schluessel';
export const isSealed = (id) => id.startsWith('e-');
const ROUNDS = 600000, CODE_ROUNDS = 1000; // der Ersatzcode ist zufällig und lang genug, das Passwort braucht viele Runden
const PAD = 256;
const enc = new TextEncoder(), dec = new TextDecoder();
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
const hex = (u) => [...u].map((b) => b.toString(16).padStart(2, '0')).join('');

// ---------- Datenschlüssel ----------
// Zum Speichern auf dem Gerät: { kid, raw }
export const newKey = () => ({ kid: hex(random(8)), raw: b64(random(32)) });
// Zum Benutzen: ein Schlüssel für den Inhalt, einer für die Dokument-Namen
export async function openKey({ kid, raw }) {
  const base = await crypto.subtle.importKey('raw', ub64(raw), 'HKDF', false, ['deriveKey']);
  const derive = (info, alg, uses) => crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode(info) }, base, alg, false, uses);
  return { kid, data: await derive('mood-inhalt', { name: 'AES-GCM', length: 256 }, ['encrypt', 'decrypt']), name: await derive('mood-name', { name: 'HMAC', hash: 'SHA-256', length: 256 }, ['sign']) };
}

// ---------- Einpacken mit Passwort oder Ersatzcode ----------
async function secretKey(secret, salt, rounds) {
  const base = await crypto.subtle.importKey('raw', enc.encode(secret.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function wrap(key, secret, rounds) {
  const s = random(16), iv = random(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(key.kid) }, await secretKey(secret, s, rounds), ub64(key.raw));
  return { s: b64(s), n: rounds, iv: b64(iv), ct: b64(new Uint8Array(ct)) };
}
export const wrapPassword = (key, pw) => wrap(key, pw, ROUNDS);
export const wrapCode = (key, code) => wrap(key, cleanCode(code), CODE_ROUNDS);
// Gibt { kid, raw } zurück oder null, wenn das Geheimnis nicht passt
async function unwrap(kid, p, secret) {
  if (!p) return null;
  const k = await secretKey(secret, ub64(p.s), p.n);
  try { return { kid, raw: b64(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub64(p.iv), additionalData: enc.encode(kid) }, k, ub64(p.ct)))) }; }
  catch (e) { return null; }
}
export async function unwrapPassword(box, pw) {
  for (const p of box.pw) { const key = await unwrap(box.kid, p, pw); if (key) return key; }
  return null;
}
export const unwrapCode = (box, code) => unwrap(box.kid, box.code, cleanCode(code));

// ---------- Ersatzcode ----------
// 20 Zeichen ohne I, L, O, U (100 Bit). Verwechslungen und Schreibweise gleicht cleanCode aus.
const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const newCode = () => [...random(20)].map((b) => ABC[b % 32]).join('').replace(/.{4}(?=.)/g, '$&-');
const cleanCode = (c) => c.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');

// ---------- Dokumente ----------
// item: { id, json, updated, deleted } -> dasselbe Format, aber unlesbar
export async function seal(key, item) {
  const id = 'e-' + hex(new Uint8Array(await crypto.subtle.sign('HMAC', key.name, enc.encode(item.id))).subarray(0, 16));
  let t = JSON.stringify({ k: item.id, u: item.updated, d: !!item.deleted, x: item.json });
  t = t.padEnd(Math.ceil(t.length / PAD) * PAD); // auffüllen, damit die Länge wenig verrät
  const iv = random(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(id) }, key.data, enc.encode(t));
  return { id, json: JSON.stringify({ v: 1, kid: key.kid, iv: b64(iv), ct: b64(new Uint8Array(ct)) }), updated: 0, deleted: false };
}
// Gibt null zurück, wenn das Dokument kaputt ist oder zu einem anderen Schlüssel gehört
export async function unseal(key, doc) {
  try {
    const box = JSON.parse(doc.json);
    const p = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub64(box.iv), additionalData: enc.encode(doc.id) }, key.data, ub64(box.ct));
    const { k, u, d, x } = JSON.parse(dec.decode(p));
    return { id: k, json: x, updated: u, deleted: d };
  } catch (e) { return null; }
}
