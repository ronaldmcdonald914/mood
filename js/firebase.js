// Firebase über die REST-Schnittstellen, ohne Firebase-Bibliothek.
//   Authentication: Konten mit E-Mail und Passwort, Passwort-Zurücksetzen per E-Mail
//   Firestore:      Einträge pro Konto unter users/{uid}/items/{id}
//
// Jedes Dokument hat die Felder
//   json     Eintrag bzw. Einstellungen als JSON-Text
//   updated  Zeitstempel der Änderung (vom Gerät), entscheidet bei Konflikten
//   deleted  true = Tag wurde gelöscht
//   srv      Zeitstempel des Servers, damit Geräte nur Neues abholen
// Was in json steht, ist verschlüsselt (siehe vault.js). Dokumente von früher sind noch lesbar.

import { FIREBASE } from './config.js?v=20261224-2';

export const configured = () => !!(FIREBASE.apiKey && FIREBASE.projectId);
const AUTH = 'https://identitytoolkit.googleapis.com/v1/accounts:';
const TOKEN = 'https://securetoken.googleapis.com/v1/token?key=';
const FS = () => `https://firestore.googleapis.com/v1/projects/${FIREBASE.projectId}/databases/(default)/documents`;
const DOC = () => `projects/${FIREBASE.projectId}/databases/(default)/documents`;

// Fehlercodes von Firebase in verständliche Sätze übersetzen
const MESSAGES = {
  EMAIL_EXISTS: 'Zu dieser E-Mail-Adresse gibt es schon ein Konto. Melde dich an.',
  EMAIL_NOT_FOUND: 'E-Mail oder Passwort stimmt nicht.',
  INVALID_PASSWORD: 'E-Mail oder Passwort stimmt nicht.',
  INVALID_LOGIN_CREDENTIALS: 'E-Mail oder Passwort stimmt nicht.',
  INVALID_EMAIL: 'Das ist keine gültige E-Mail-Adresse.',
  MISSING_PASSWORD: 'Bitte ein Passwort eingeben.',
  WEAK_PASSWORD: 'Das Passwort braucht mindestens 6 Zeichen.',
  USER_DISABLED: 'Dieses Konto ist gesperrt.',
  TOO_MANY_ATTEMPTS_TRY_LATER: 'Zu viele Versuche. Bitte warte ein paar Minuten.',
  CREDENTIAL_TOO_OLD_LOGIN_AGAIN: 'Bitte melde dich neu an.',
  TOKEN_EXPIRED: 'Bitte melde dich neu an.',
  INVALID_REFRESH_TOKEN: 'Bitte melde dich neu an.',
  USER_NOT_FOUND: 'Dieses Konto gibt es nicht mehr.',
  OPERATION_NOT_ALLOWED: 'Anmelden mit E-Mail ist in Firebase noch nicht eingeschaltet.',
};
class FirebaseError extends Error {
  constructor(code, status) { super(MESSAGES[String(code).split(' ')[0]] || 'Das hat nicht geklappt (' + code + ').'); this.code = code; this.status = status; }
}

// Hängt eine Anfrage (z. B. vom iPhone beim Verlassen angehalten), bricht sie ab, sonst käme keine Synchronisierung mehr dran
const limit = () => AbortSignal.timeout?.(30000);

async function post(url, body, headers = {}) {
  let r;
  try { r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: limit() }); }
  catch (e) { const err = new Error('Keine Verbindung. Prüfe dein Internet.'); err.offline = true; throw err; }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new FirebaseError(j.error?.message || 'HTTP ' + r.status, r.status);
  return j;
}

// ---------- Authentication ----------
// Ergebnis: { uid, email, idToken, refreshToken, exp }
const session = (j) => ({ uid: j.localId || j.user_id, email: j.email, idToken: j.idToken || j.id_token, refreshToken: j.refreshToken || j.refresh_token, exp: Date.now() + (+(j.expiresIn || j.expires_in || 3600) - 60) * 1000 });

export async function signUp(email, password) { return session(await post(AUTH + 'signUp?key=' + FIREBASE.apiKey, { email, password, returnSecureToken: true })); }
export async function signIn(email, password) { return session(await post(AUTH + 'signInWithPassword?key=' + FIREBASE.apiKey, { email, password, returnSecureToken: true })); }
export async function refresh(s) {
  let r;
  try { r = await fetch(TOKEN + FIREBASE.apiKey, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(s.refreshToken), signal: limit() }); }
  catch (e) { const err = new Error('Keine Verbindung.'); err.offline = true; throw err; }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new FirebaseError(j.error?.message || 'HTTP ' + r.status, r.status);
  return { ...session(j), email: s.email };
}
// E-Mail mit Link zum Zurücksetzen. Firebase verrät dabei nicht, ob es die Adresse gibt.
export async function sendReset(email) {
  const body = { requestType: 'PASSWORD_RESET', email, continueUrl: location.origin + location.pathname };
  try { await post(AUTH + 'sendOobCode?key=' + FIREBASE.apiKey, body, { 'X-Firebase-Locale': 'de' }); }
  catch (e) {
    // Adresse der App nicht freigegeben: ohne Rücksprung-Link nochmal versuchen
    if (String(e.code || '').includes('UNAUTHORIZED') || String(e.code || '').includes('CONTINUE_URI')) { delete body.continueUrl; await post(AUTH + 'sendOobCode?key=' + FIREBASE.apiKey, body, { 'X-Firebase-Locale': 'de' }); }
    else throw e;
  }
}
export async function changePassword(idToken, password) { return session(await post(AUTH + 'update?key=' + FIREBASE.apiKey, { idToken, password, returnSecureToken: true })); }
export async function deleteAccount(idToken) { await post(AUTH + 'delete?key=' + FIREBASE.apiKey, { idToken }); }

// ---------- Firestore ----------
const auth = (s) => ({ Authorization: 'Bearer ' + s.idToken });

// Holt alle Dokumente, die der Server nach `since` (ISO-Zeit) gespeichert hat
export async function pull(s, since) {
  const q = { structuredQuery: {
    from: [{ collectionId: 'items' }],
    where: { fieldFilter: { field: { fieldPath: 'srv' }, op: 'GREATER_THAN', value: { timestampValue: since || '1970-01-01T00:00:00Z' } } },
    orderBy: [{ field: { fieldPath: 'srv' }, direction: 'ASCENDING' }],
  } };
  const rows = await post(`${FS()}/users/${s.uid}:runQuery`, q, auth(s));
  return rows.filter((r) => r.document).map(({ document: d }) => ({
    id: d.name.split('/').pop(),
    json: d.fields.json?.stringValue,
    updated: +(d.fields.updated?.integerValue || 0),
    deleted: !!d.fields.deleted?.booleanValue,
    srv: d.fields.srv?.timestampValue,
    time: d.updateTime,
  }));
}

// Ein einzelnes Dokument: { json, time } oder null
export async function get(s, id) {
  let r;
  try { r = await fetch(`${FS()}/users/${s.uid}/items/${id}`, { headers: auth(s), cache: 'no-store', signal: limit() }); }
  catch (e) { const err = new Error('Keine Verbindung. Prüfe dein Internet.'); err.offline = true; throw err; }
  if (r.status === 404) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new FirebaseError(j.error?.message || 'HTTP ' + r.status, r.status);
  return { json: j.fields.json?.stringValue, time: j.updateTime };
}

// Schreibt Dokumente: items = [{ id, json, updated, deleted, was }]
// was (optional): nur schreiben, wenn das Dokument noch den Stand `was` hat (null = noch nicht existiert)
export async function push(s, items) {
  for (let i = 0; i < items.length; i += 400) { // höchstens 500 Schreibvorgänge pro Anfrage
    const writes = items.slice(i, i + 400).map((it) => ({
      update: { name: `${DOC()}/users/${s.uid}/items/${it.id}`, fields: {
        json: { stringValue: it.json || '' }, updated: { integerValue: String(it.updated || 0) }, deleted: { booleanValue: !!it.deleted },
      } },
      updateTransforms: [{ fieldPath: 'srv', setToServerValue: 'REQUEST_TIME' }],
      ...(it.was === undefined ? {} : { currentDocument: it.was ? { updateTime: it.was } : { exists: false } }),
    }));
    await post(`${FS()}:commit`, { writes }, auth(s));
  }
}

// Löscht Dokumente aus pull(), aber nur, wenn sie seitdem niemand geändert hat
export async function remove(s, docs) {
  for (let i = 0; i < docs.length; i += 400) {
    await post(`${FS()}:commit`, { writes: docs.slice(i, i + 400).map((d) => ({ delete: `${DOC()}/users/${s.uid}/items/${d.id}`, currentDocument: { updateTime: d.time } })) }, auth(s));
  }
}
// Alle Dokumente eines Kontos löschen
export async function wipe(s) { await remove(s, await pull(s, null)); }
