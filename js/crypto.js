// Verschlüsselung für den Online-Speicher (Web Crypto, AES-GCM 256).
//
// Prinzip: Ein zufälliger Datenschlüssel verschlüsselt die Einträge. Dieser Schlüssel
// liegt zweimal verpackt im Tresor (vault.json): einmal mit dem Passwort, einmal mit
// dem Wiederherstellungscode. Aus Passwort/Code wird per PBKDF2 ein Schlüssel abgeleitet.

const enc8 = new TextEncoder(), dec8 = new TextDecoder();

export const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
export const ub64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
export const textToB64 = (t) => b64(enc8.encode(t));
export const b64ToText = (t) => dec8.decode(ub64(t));
export const randomB64 = (n) => b64(crypto.getRandomValues(new Uint8Array(n)));

export async function deriveKey(secret, salt) {
  const base = await crypto.subtle.importKey('raw', enc8.encode(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: ub64(salt), iterations: 310000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}
export async function encrypt(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc8.encode(JSON.stringify(obj)));
  return { iv: b64(iv), ct: b64(new Uint8Array(c)) };
}
export async function decrypt(key, box) {
  const p = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub64(box.iv) }, key, ub64(box.ct));
  return JSON.parse(dec8.decode(p));
}

export const newDataKey = async () => rawOf(await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']));
export const importKey = (raw) => crypto.subtle.importKey('raw', ub64(raw), 'AES-GCM', true, ['encrypt', 'decrypt']);
export const rawOf = async (k) => b64(new Uint8Array(await crypto.subtle.exportKey('raw', k)));

// Datenschlüssel mit einem Passwort oder Code verpacken
export async function wrap(secret, dataKeyRaw) {
  const salt = randomB64(16);
  return { salt, box: await encrypt(await deriveKey(secret, salt), { k: dataKeyRaw }) };
}
export async function unwrap(secret, w) { return (await decrypt(await deriveKey(secret, w.salt), w.box)).k; }

// ---------- Wiederherstellungscode: 20 Zeichen, z. B. ABCD-EFGH-JKLM-NPQR-STUV ----------
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // ohne 0/O und 1/I
export function newCode() {
  const r = crypto.getRandomValues(new Uint8Array(20));
  let c = '';
  for (let i = 0; i < 20; i++) { c += ALPHABET[r[i] % 32]; if (i % 4 === 3 && i < 19) c += '-'; }
  return c;
}
export const normCode = (c) => String(c).toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0').replace(/I/g, '1');

// ---------- PIN (nur als Hash gespeichert) ----------
export async function hashPin(pin, salt) {
  try {
    const b = await crypto.subtle.digest('SHA-256', enc8.encode(salt + ':' + pin));
    return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  } catch (e) { // Notlösung ohne Web Crypto (nur unsichere Verbindungen)
    let h = 5381; for (const c of salt + ':' + pin) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return 'x' + h;
  }
}
