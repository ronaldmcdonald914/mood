// Umzug vom früheren GitHub-Speicher (Repository mood-daten).
// Geräte, die damit verbunden waren, holen beim Anmelden einmal den letzten Stand
// von dort ab. Danach wird die alte Verbindung vom Gerät gelöscht.

import { KEYS } from './config.js?v=20261221-25';
import { S, upgradeWho } from './store.js?v=20261221-25';
import { decrypt, importKey } from './crypto.js?v=20261221-25';
import { getJson } from './github.js?v=20261221-25';
import { local } from './util.js?v=20261221-25';

export async function legacyPull() {
  let old = null;
  try { old = JSON.parse(local(KEYS.sync) || 'null'); } catch (e) { old = null; }
  if (!old?.key) return false;
  const f = await getJson(old.repo, 'data.json', old.token);
  if (f) {
    const R = await decrypt(await importKey(old.key), f.data);
    for (const k in R.deleted || {}) if ((R.deleted[k] || 0) > (S.deleted[k] || 0)) S.deleted[k] = R.deleted[k];
    for (const k in R.entries || {}) {
      const r = R.entries[k], l = S.entries[k];
      if ((r.updated || 0) > (S.deleted[k] || 0) && (!l || (r.updated || 0) > (l.updated || 0))) S.entries[k] = r;
    }
    for (const k in S.deleted) if (S.entries[k] && (S.entries[k].updated || 0) <= S.deleted[k]) delete S.entries[k];
    if (R.settings && (R.setTs || 0) > (S.setTs || 0)) { S.settings = upgradeWho(R.settings); S.setTs = R.setTs; }
  }
  for (const k of [KEYS.sync, KEYS.joinAsked, KEYS.mail]) local(k, null);
  return true;
}
