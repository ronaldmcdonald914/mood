// Lesen einer Datei über die GitHub-API (nur noch für den Umzug vom alten Speicher).

import { b64ToText } from './crypto.js?v=20261222-11';

// Besitzer des Repositorys = Teil vor .github.io in der Adresse der App
export const OWNER = location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] : 'ronaldmcdonald914';

function httpError(status) { const e = new Error('HTTP ' + status); e.status = status; return e; }

function gh(path, token, accept) {
  const headers = { Accept: accept || 'application/vnd.github+json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  return fetch('https://api.github.com/repos/' + path, { headers, cache: 'no-store' });
}

// Liest eine JSON-Datei. Ergebnis: { sha, data } oder null, wenn es sie nicht gibt.
export async function getJson(repo, name, token) {
  const r = await gh(`${OWNER}/${repo}/contents/${name}?t=${Date.now()}`, token);
  if (r.status === 404) return null;
  if (!r.ok) throw httpError(r.status);
  const j = await r.json();
  let text;
  if (j.encoding === 'base64' && j.content) text = b64ToText(j.content.replace(/\s/g, ''));
  else { // Dateien über 1 MB liefert die API nur als Rohdaten
    const raw = await gh(`${OWNER}/${repo}/contents/${name}?t=${Date.now()}`, token, 'application/vnd.github.raw');
    if (!raw.ok) throw httpError(raw.status);
    text = await raw.text();
  }
  return { sha: j.sha, data: JSON.parse(text) };
}
