// Zugriff auf Dateien in einem GitHub-Repository über die GitHub-API.

import { b64ToText, textToB64 } from './crypto.js?v=20261220-5';

// Besitzer des Repositorys = Teil vor .github.io in der Adresse der App
export const OWNER = location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] : 'ronaldmcdonald914';

export function httpError(status) { const e = new Error('HTTP ' + status); e.status = status; return e; }

export async function gh(path, { token, method = 'GET', body, accept } = {}) {
  const headers = { Accept: accept || 'application/vnd.github+json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body) headers['Content-Type'] = 'application/json';
  return fetch('https://api.github.com/repos/' + path, { method, headers, body: body && JSON.stringify(body), cache: 'no-store' });
}

export async function repoInfo(repo, token) { return gh(`${OWNER}/${repo}`, { token }); }

// Liest eine JSON-Datei. Ergebnis: { sha, data } oder null, wenn es sie nicht gibt.
export async function getJson(repo, name, token) {
  const r = await gh(`${OWNER}/${repo}/contents/${name}?t=${Date.now()}`, { token });
  if (r.status === 404) return null;
  if (!r.ok) throw httpError(r.status);
  const j = await r.json();
  let text;
  if (j.encoding === 'base64' && j.content) text = b64ToText(j.content.replace(/\s/g, ''));
  else { // Dateien über 1 MB liefert die API nur als Rohdaten
    const raw = await gh(`${OWNER}/${repo}/contents/${name}?t=${Date.now()}`, { token, accept: 'application/vnd.github.raw' });
    if (!raw.ok) throw httpError(raw.status);
    text = await raw.text();
  }
  return { sha: j.sha, data: JSON.parse(text) };
}

// Schreibt eine JSON-Datei. sha = Stand, der überschrieben wird (null bei neuer Datei).
export async function putJson(repo, name, obj, sha, token, message) {
  const body = { message, content: textToB64(JSON.stringify(obj)) };
  if (sha) body.sha = sha;
  const r = await gh(`${OWNER}/${repo}/contents/${name}`, { token, method: 'PUT', body });
  if (!r.ok) throw httpError(r.status);
  return (await r.json()).content.sha;
}
