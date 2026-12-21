// Dialog für Anmelden, Konto erstellen und Passwort zurücksetzen.

import { KEYS } from '../config.js?v=20261221-12';
import * as account from '../account.js?v=20261221-12';
import { hooks } from '../hooks.js?v=20261221-12';
import { $, esc, local } from '../util.js?v=20261221-12';

const st = { mode: 'login', email: '', msg: '', done: null };
const FACE = '<svg class="lf" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="19" style="fill:var(--c10)"/><circle cx="14.5" cy="16" r="2" style="fill:#fff"/><circle cx="25.5" cy="16" r="2" style="fill:#fff"/><path d="M13 23Q20 31 27 23" style="fill:none;stroke:#fff;stroke-width:2.3;stroke-linecap:round"/></svg>';

const TEXT = {
  login: ['Anmelden', 'Melde dich an, dann sind deine Einträge auf allen Geräten da.', 'Anmelden'],
  register: ['Konto erstellen', 'Mit deiner E-Mail-Adresse und einem Passwort. Einträge, die schon auf diesem Gerät sind, kommen in dein Konto.', 'Konto erstellen'],
  reset: ['Passwort zurücksetzen', 'Du bekommst eine E-Mail mit einem Link, über den du ein neues Passwort festlegst.', 'E-Mail senden'],
};

function render() {
  const m = st.mode;
  if (m === 'sent') {
    return `${FACE}<h1>E-Mail ist unterwegs</h1>
    <p class="note">Wir haben eine E-Mail an <b>${esc(st.email)}</b> geschickt. Öffne den Link darin, lege ein neues Passwort fest und melde dich danach hier an. Schau auch im Spam-Ordner nach.</p>
    <div class="form"><button class="btn" data-act="aclogin">Zur Anmeldung</button></div>`;
  }
  const [title, note, button] = TEXT[m];
  const pw = (id, ph, ac) => `<input class="fld" id="${id}" type="password" autocomplete="${ac}" placeholder="${ph}" aria-label="${ph}">`;
  return `${FACE}<h1>${title}</h1><p class="note">${note}</p>
  <form id="aform" class="form" data-mode="${m}">
    <input class="fld" id="aemail" type="email" inputmode="email" autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="E-Mail" aria-label="E-Mail" value="${esc(st.email)}">
    ${m === 'login' ? pw('apw', 'Passwort', 'current-password') : ''}
    ${m === 'register' ? pw('apw', 'Passwort (mind. 8 Zeichen)', 'new-password') + pw('apw2', 'Passwort wiederholen', 'new-password') : ''}
    <button class="btn">${button}</button>
  </form>
  <p class="msg" id="amsg" role="status">${esc(st.msg)}</p>
  ${m === 'login' ? '<button class="lk" data-act="acreset">Passwort vergessen?</button><button class="lk" data-act="acreg">Noch kein Konto? Konto erstellen</button>' : ''}
  ${m === 'register' ? '<button class="lk" data-act="aclogin">Schon ein Konto? Anmelden</button>' : ''}
  ${m === 'reset' ? '<button class="lk" data-act="aclogin">Zurück zur Anmeldung</button>' : ''}
  <button class="lk" data-act="acskip">${account.session ? 'Abbrechen' : 'Ohne Konto nutzen'}</button>`;
}

function paint() {
  const box = $('#acct');
  box.innerHTML = render();
  box.hidden = false;
  const first = [...box.querySelectorAll('input')].find((i) => !i.value);
  setTimeout(() => first?.focus(), 50);
}

// mode: login | register | reset. done() läuft, wenn der Dialog geschlossen wird.
export function showAccount(mode = 'login', { email, done } = {}) {
  st.mode = mode; st.msg = '';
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
  if (a === 'acskip') { close(); return true; }
  return false;
}

export async function handleAccountForm(form) {
  const m = form.dataset.mode, msg = $('#amsg'), btn = form.querySelector('.btn');
  const email = $('#aemail').value.trim(), pw = $('#apw')?.value || '';
  st.email = email;
  const err = !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? 'Bitte eine gültige E-Mail-Adresse eingeben.'
    : m === 'login' && !pw ? 'Bitte dein Passwort eingeben.'
    : m === 'register' && pw.length < 8 ? 'Das Passwort braucht mindestens 8 Zeichen.'
    : m === 'register' && pw !== $('#apw2').value ? 'Die Passwörter sind nicht gleich.' : '';
  if (err) { msg.className = 'msg'; msg.textContent = err; return; }
  btn.disabled = true; msg.className = 'msg busy'; msg.textContent = 'Einen Moment …';
  try {
    if (m === 'reset') { await account.resetPassword(email); st.mode = 'sent'; paint(); return; }
    if (m === 'login') await account.login(email, pw);
    else await account.register(email, pw);
    close();
  } catch (e) {
    btn.disabled = false; msg.className = 'msg'; msg.textContent = e.message || 'Das hat nicht geklappt.';
  }
}
