// Verschlüsselung der Online-Einträge: In der Firebase-Konsole ist nichts zu erkennen.
//
// Ein zufälliger Datenschlüssel pro Konto verschlüsselt alle Dokumente (AES-GCM). Er liegt auf
// angemeldeten Geräten und online im Dokument KEY_ID: { v: 2, kid, raw }. kid ist sein Name.
// Bewusst so, damit nach "Passwort vergessen" alles wieder da ist. Wer Zugriff auf die Datenbank
// hat und es darauf anlegt, könnte die Einträge deshalb entschlüsseln.
// Früher (v: 1) war er mit dem Passwort verpackt: { v: 1, kid, pw: [Päckchen] }, Päckchen = { s: Salz, n: Runden, iv, ct }
//
// Ein verschlüsseltes Dokument heißt 'e-…' (aus dem Schlüssel berechnet, verrät weder Datum noch Namen).
// Sein Feld json: { v: 1, kid, iv, ct }, darin verschlüsselt { k: Schlüssel, u: updated, d: gelöscht, x: Inhalt }.
// Die offenen Felder updated und deleted bleiben 0 und false. Alte App-Versionen überspringen solche Dokumente.

import { b64, ub64 } from './crypto.js?v=20261222-21';

export const KEY_ID = 'schluessel';
export const isSealed = (id) => id.startsWith('e-');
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

// ---------- Mit dem Passwort verpackte Schlüssel (v: 1) öffnen ----------
async function secretKey(secret, salt, rounds) {
  const base = await crypto.subtle.importKey('raw', enc.encode(secret.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
// Gibt { kid, raw } zurück oder null, wenn das Geheimnis nicht passt
async function unwrap(kid, p, secret) {
  const k = await secretKey(secret, ub64(p.s), p.n);
  try { return { kid, raw: b64(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub64(p.iv), additionalData: enc.encode(kid) }, k, ub64(p.ct)))) }; }
  catch (e) { return null; }
}
export async function unwrapPassword(box, pw) {
  for (const p of box.pw) { const key = await unwrap(box.kid, p, pw); if (key) return key; }
  return null;
}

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
