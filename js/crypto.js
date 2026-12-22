// Kryptografie-Helfer: PIN-Hash und Entschlüsseln des alten GitHub-Speichers (Umzug).
// Die Verschlüsselung der Online-Einträge steht in vault.js.

const enc8 = new TextEncoder(), dec8 = new TextDecoder();

export const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
export const ub64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
export const b64ToText = (t) => dec8.decode(ub64(t));
export const randomB64 = (n) => b64(crypto.getRandomValues(new Uint8Array(n)));

// AES-GCM (alter Online-Speicher)
export const importKey = (raw) => crypto.subtle.importKey('raw', ub64(raw), 'AES-GCM', false, ['decrypt']);
export async function decrypt(key, box) {
  const p = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub64(box.iv) }, key, ub64(box.ct));
  return JSON.parse(dec8.decode(p));
}

// PIN (nur als Hash gespeichert)
export async function hashPin(pin, salt) {
  try {
    const b = await crypto.subtle.digest('SHA-256', enc8.encode(salt + ':' + pin));
    return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  } catch (e) { // Notlösung ohne Web Crypto (nur unsichere Verbindungen)
    let h = 5381; for (const c of salt + ':' + pin) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return 'x' + h;
  }
}
