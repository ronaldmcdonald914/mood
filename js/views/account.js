// Dialog für Anmelden, Konto erstellen, Passwort zurücksetzen und altes Passwort nach dem Zurücksetzen.

import { KEYS } from '../config.js?v=20261222-19';
import * as account from '../account.js?v=20261222-19';
import { hooks } from '../hooks.js?v=20261222-19';
import { $, esc, local } from '../util.js?v=20261222-19';

const st = { mode: 'login', email: '', msg: '', done: null };
const PEN = '<svg class="lf" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4.5L16 4.5a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19z"/><path d="M14 6.5l3.5 3.5M13 20h7"/></svg>';

const TEXT = {
  login: ['Anmelden', 'Melde dich an, dann sind deine Einträge auf allen Geräten da.', 'Anmelden'],
  register: ['Konto erstellen', 'Mit deiner E-Mail-Adresse und einem Passwort. Einträge, die schon auf diesem Gerät sind, kommen in dein Konto. Merk dir das Passwort gut: Nur damit lassen sich deine Einträge lesen.', 'Konto erstellen'],
  reset: ['Passwort zurücksetzen', 'Du bekommst eine E-Mail mit einem Link, über den du ein neues Passwort festlegst. Deine Einträge bleiben nur lesbar, wenn du noch auf einem Gerät angemeldet bist oder dein altes Passwort wieder weißt.', 'E-Mail senden'],
  unlock: ['Verschlüsselung', 'Deine Einträge werden online jetzt verschlüsselt gespeichert, sodass nur du sie lesen kannst. Gib dafür einmal dein Passwort ein.', 'Weiter'],
};

export const pwField = (id, ph, ac) => `<input class="fld" id="${id}" type="password" autocomplete="${ac}" placeholder="${ph}" aria-label="${ph}">`;

function render() {
  const m = st.mode;
  if (m === 'sent') {
    return `${PEN}<h1>E-Mail ist unterwegs</h1>
    <p class="note">Wir haben eine E-Mail an <b>${esc(st.email)}</b> geschickt. Öffne den Link darin, lege ein neues Passwort fest und melde dich danach hier an. Schau auch im Spam-Ordner nach.</p>
    <div class="form"><button class="btn" data-act="aclogin">Zur Anmeldung</button></div>`;
  }
  if (m === 'oldpw') {
    return `${PEN}<h1>Altes Passwort</h1>
    <p class="note">Dein Passwort ist neu, deine Einträge sind aber noch mit dem alten verschlüsselt. Fällt es dir wieder ein? Oder bist du noch auf einem anderen Gerät angemeldet? Dann melde dich zuerst dort mit dem neuen Passwort an und danach hier.</p>
    <form id="aform" class="form" data-mode="oldpw">
      ${pwField('aold', 'Altes Passwort', 'off')}
      <button class="btn">Weiter</button>
    </form>
    <p class="msg" id="amsg" role="status">${esc(st.msg)}</p>
    <button class="lk" data-act="acover">Ohne altes Passwort neu anfangen</button>
    <button class="lk" data-act="acskip">Abbrechen</button>`;
  }
  const [title, note, button] = TEXT[m];
  return `${PEN}<h1>${title}</h1><p class="note">${note}</p>
  <form id="aform" class="form" data-mode="${m}">
    <input class="fld" id="aemail" type="email" inputmode="email" autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="E-Mail" aria-label="E-Mail" value="${esc(st.email)}"${m === 'unlock' ? ' readonly' : ''}>
    ${m === 'login' || m === 'unlock' ? pwField('apw', 'Passwort', 'current-password') : ''}
    ${m === 'register' ? pwField('apw', 'Passwort (mind. 8 Zeichen)', 'new-password') + pwField('apw2', 'Passwort wiederholen', 'new-password') : ''}
    <button class="btn">${button}</button>
  </form>
  <p class="msg" id="amsg" role="status">${esc(st.msg)}</p>
  ${m === 'unlock' ? '<button class="lk" data-act="acreset">Passwort vergessen?</button>' : ''}
  ${m === 'login' ? '<button class="lk" data-act="acreset">Passwort vergessen?</button><button class="lk" data-act="acreg">Noch kein Konto? Konto erstellen</button>' : ''}
  ${m === 'register' ? '<button class="lk" data-act="aclogin">Schon ein Konto? Anmelden</button>' : ''}
  ${m === 'reset' ? '<button class="lk" data-act="aclogin">Zurück zur Anmeldung</button>' : ''}
  <button class="lk" data-act="acskip">${m === 'unlock' ? 'Später' : account.session ? 'Abbrechen' : 'Ohne Konto nutzen'}</button>`;
}

function paint() {
  const box = $('#acct');
  box.innerHTML = render();
  box.hidden = false;
  const first = [...box.querySelectorAll('input')].find((i) => !i.value);
  setTimeout(() => first?.focus(), 50);
}

// mode: login | register | reset | unlock (Passwort für die Verschlüsselung) | oldpw. done() läuft, wenn der Dialog geschlossen wird.
export function showAccount(mode = 'login', { email, done } = {}) {
  st.mode = mode; st.msg = ''; st.overArm = false;
  st.email = email ?? (st.email || account.session?.email || '');
  if (done !== undefined) st.done = done;
  paint();
}
export const accountOpen = () => !$('#acct').hidden;
function close() {
  $('#acct').hidden = true;
  local(KEYS.accountAsked, '1');
  const d = st.done; st.done = null;
  hooks.refresh();
  d && d();
}

export function handleAccountClick(b) {
  const a = b.dataset.act;
  const keepEmail = () => { const e = $('#aemail'); if (e) st.email = e.value.trim(); };
  if (a === 'aclogin') { keepEmail(); showAccount('login'); return true; }
  if (a === 'acreg') { keepEmail(); showAccount('register'); return true; }
  if (a === 'acreset') { keepEmail(); showAccount('reset'); return true; }
  if (a === 'acskip') { account.cancelWaiting(); close(); return true; }
  if (a === 'acover') {
    if (!st.overArm) { st.overArm = true; b.textContent = 'Wirklich? Alle Einträge im Konto werden gelöscht'; return true; }
    b.disabled = true;
    run(() => account.startOver(), $('#aform .btn')).finally(() => { b.disabled = false; });
    return true;
  }
  return false;
}

// Führt etwas aus, zeigt Fehler an und schließt danach den Dialog oder zeigt den nächsten Schritt
async function run(fn, btn) {
  const msg = $('#amsg');
  btn.disabled = true; msg.className = 'msg busy'; msg.textContent = 'Einen Moment …';
  try {
    const next = await fn();
    if (next) { showAccount(next); return; }
    close();
  } catch (e) {
    btn.disabled = false; msg.className = 'msg'; msg.textContent = e.message || 'Das hat nicht geklappt.';
  }
}

export async function handleAccountForm(form) {
  const m = form.dataset.mode, msg = $('#amsg'), btn = form.querySelector('.btn');
  if (m === 'oldpw') {
    const text = $('#aold').value;
    if (text) await run(() => account.enterOldPassword(text), btn);
    return;
  }
  const email = $('#aemail').value.trim(), pw = $('#apw')?.value || '';
  st.email = email;
  const err = !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? 'Bitte eine gültige E-Mail-Adresse eingeben.'
    : (m === 'login' || m === 'unlock') && !pw ? 'Bitte dein Passwort eingeben.'
    : m === 'register' && pw.length < 8 ? 'Das Passwort braucht mindestens 8 Zeichen.'
    : m === 'register' && pw !== $('#apw2').value ? 'Die Passwörter sind nicht gleich.' : '';
  if (err) { msg.className = 'msg'; msg.textContent = err; return; }
  await run(async () => {
    if (m === 'reset') { await account.resetPassword(email); return 'sent'; }
    return await (m === 'register' ? account.register : account.login)(email, pw) ? '' : 'oldpw';
  }, btn);
}
