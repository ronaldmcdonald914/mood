"""Automatische Tests für die Mood-App.

Startet die App auf einem lokalen Webserver, simuliert GitHub (kein echter Zugriff)
und klickt die wichtigsten Abläufe in einem Browser durch.

Voraussetzungen:  pip install playwright  und ein Chrome/Chromium
Aufruf:           python3 tests/test_app.py            (alle Tests)
                  python3 tests/test_app.py sync pin   (nur bestimmte Tests)
"""
import base64, functools, hashlib, http.server, json, os, re, shutil, sys, threading, traceback
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOKEN = 'github_pat_TEST'
CHROME = shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('chromium-browser')


# ---------- Lokaler Webserver ----------
def start_server():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    handler = functools.partial(Quiet, directory=ROOT)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return f'http://127.0.0.1:{srv.server_address[1]}/index.html'


# ---------- Simuliertes GitHub ----------
class FakeGitHub:
    def __init__(self):
        self.files = {}  # Name -> (base64, sha)

    def text(self, name):
        return base64.b64decode(self.files[name][0]).decode()

    def handle(self, route, req):
        H = {'access-control-allow-origin': '*', 'content-type': 'application/json'}
        if req.method == 'OPTIONS':
            return route.fulfill(status=204, headers={**H, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'})
        m = re.match(r'https://api\.github\.com/repos/([^/]+)/([^/?]+)(/contents/([^?]+))?', req.url)
        auth = req.headers.get('authorization', '')
        name = m and m.group(4)
        if not m:
            return route.fulfill(status=404, headers=H, body='{}')
        if not name:  # Repository-Info
            if auth != 'Bearer ' + TOKEN:
                return route.fulfill(status=401, headers=H, body='{}')
            return route.fulfill(status=200, headers=H, body=json.dumps({'private': False, 'permissions': {'push': True}}))
        if req.method == 'GET':
            if name not in self.files:
                return route.fulfill(status=404, headers=H, body='{}')
            c, sha = self.files[name]
            if 'raw' in req.headers.get('accept', ''):
                return route.fulfill(status=200, headers=H, body=base64.b64decode(c))
            return route.fulfill(status=200, headers=H, body=json.dumps({'sha': sha, 'encoding': 'base64', 'content': c}))
        if req.method == 'PUT':
            if auth != 'Bearer ' + TOKEN:
                return route.fulfill(status=401, headers=H, body='{}')
            b = json.loads(req.post_data)
            if name in self.files and b.get('sha') != self.files[name][1]:
                return route.fulfill(status=409, headers=H, body='{}')
            sha = hashlib.sha1(b['content'].encode()).hexdigest()
            self.files[name] = (b['content'], sha)
            return route.fulfill(status=200, headers=H, body=json.dumps({'content': {'sha': sha}}))


class FakeFirebase:
    """Simuliert Firebase Authentication und Firestore (nur was die App nutzt)."""
    def __init__(self):
        self.users = {}      # email -> {uid, pw}
        self.tokens = {}     # idToken/refreshToken -> uid
        self.docs = {}       # uid -> {id: dict}
        self.resets = []     # E-Mails, an die ein Link ging
        self.tick = 0

    def now(self):
        import datetime
        self.tick += 1
        t = datetime.datetime(2026, 1, 1) + datetime.timedelta(seconds=self.tick, microseconds=self.tick * 7)
        return t.strftime('%Y-%m-%dT%H:%M:%S.%fZ')

    def login_result(self, uid, email):
        n = len(self.tokens)
        idt, ref = f'id{n}-{uid}', f'ref{n}-{uid}'
        self.tokens[idt] = uid; self.tokens[ref] = uid
        return {'localId': uid, 'email': email, 'idToken': idt, 'refreshToken': ref, 'expiresIn': '3600'}

    def handle(self, route, req):
        H = {'access-control-allow-origin': '*', 'content-type': 'application/json'}
        if req.method == 'OPTIONS':
            return route.fulfill(status=204, headers={**H, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'})
        ok = lambda body: route.fulfill(status=200, headers=H, body=json.dumps(body))
        err = lambda code, status=400: route.fulfill(status=status, headers=H, body=json.dumps({'error': {'message': code, 'code': status}}))
        url = req.url
        if 'identitytoolkit' in url:
            b = json.loads(req.post_data or '{}'); op = url.split('accounts:')[1].split('?')[0]
            if op == 'signUp':
                if b['email'] in self.users: return err('EMAIL_EXISTS')
                if len(b['password']) < 6: return err('WEAK_PASSWORD : Password should be at least 6 characters')
                uid = 'u' + str(len(self.users) + 1); self.users[b['email']] = {'uid': uid, 'pw': b['password']}
                return ok(self.login_result(uid, b['email']))
            if op == 'signInWithPassword':
                u = self.users.get(b['email'])
                if not u or u['pw'] != b['password']: return err('INVALID_LOGIN_CREDENTIALS')
                return ok(self.login_result(u['uid'], b['email']))
            if op == 'sendOobCode':
                self.resets.append(b['email']); return ok({'email': b['email']})
            uid = self.tokens.get(b.get('idToken'))
            if not uid: return err('INVALID_ID_TOKEN')
            email = next(e for e, u in self.users.items() if u['uid'] == uid)
            if op == 'update':
                self.users[email]['pw'] = b['password']
                return ok(self.login_result(uid, email))
            if op == 'delete':
                del self.users[email]; return ok({})
        if 'securetoken' in url:
            ref = re.search(r'refresh_token=([^&]+)', req.post_data).group(1)
            uid = self.tokens.get(ref)
            if not uid: return err('INVALID_REFRESH_TOKEN')
            email = next(e for e, u in self.users.items() if u['uid'] == uid)
            r = self.login_result(uid, email)
            return ok({'user_id': uid, 'id_token': r['idToken'], 'refresh_token': r['refreshToken'], 'expires_in': '3600'})
        if 'firestore' in url:
            uid = self.tokens.get(req.headers.get('authorization', '').replace('Bearer ', ''))
            if not uid: return err('UNAUTHENTICATED', 401)
            b = json.loads(req.post_data or '{}')
            if req.method == 'GET':  # einzelnes Dokument
                owner, doc_id = re.search(r'/users/([^/]+)/items/([^/?]+)$', url).groups()
                if owner != uid: return err('PERMISSION_DENIED', 403)
                d = self.docs.get(uid, {}).get(doc_id)
                return ok({'fields': {'json': {'stringValue': d['json']}}, 'updateTime': d['srv']}) if d else err('NOT_FOUND', 404)
            if url.endswith(':runQuery'):
                owner = re.search(r'/users/([^:/]+):runQuery', url).group(1)
                if owner != uid: return err('PERMISSION_DENIED', 403)
                since = b['structuredQuery']['where']['fieldFilter']['value']['timestampValue']
                rows = [{'document': {'updateTime': d['srv'], 'name': f'x/users/{uid}/items/{i}', 'fields': {
                    'json': {'stringValue': d['json']}, 'updated': {'integerValue': str(d['updated'])},
                    'deleted': {'booleanValue': d['deleted']}, 'srv': {'timestampValue': d['srv']}}}}
                    for i, d in sorted(self.docs.get(uid, {}).items(), key=lambda x: x[1]['srv']) if d['srv'] > since]
                return ok(rows or [{'readTime': self.now()}])
            if url.endswith(':commit'):
                target = lambda w: w.get('update', {}).get('name') or w.get('delete')
                for w in b['writes']:  # Bedingungen zuerst: alles oder nichts
                    c = w.get('currentDocument'); d = self.docs.get(uid, {}).get(target(w).split('/')[-1])
                    if c and (d if c.get('exists') is False else not d or d['srv'] != c['updateTime']): return err('FAILED_PRECONDITION')
                for w in b['writes']:
                    name = target(w)
                    owner, doc_id = re.search(r'/users/([^/]+)/items/([^/]+)$', name).groups()
                    if owner != uid: return err('PERMISSION_DENIED', 403)
                    if 'delete' in w: self.docs.get(uid, {}).pop(doc_id, None); continue
                    f = w['update']['fields']
                    self.docs.setdefault(uid, {})[doc_id] = {'json': f['json']['stringValue'], 'updated': int(f['updated']['integerValue']),
                                                             'deleted': f['deleted']['booleanValue'], 'srv': self.now()}
                return ok({'writeResults': []})
        return err('NOT_FOUND', 404)


def sealed(fb, uid='u1'):
    """Verschlüsselte Einträge eines Kontos. Prüft, dass sonst nur der verpackte Schlüssel online liegt."""
    ids = set(fb.docs.get(uid, {})) - {'schluessel'}
    assert all(re.fullmatch('e-[0-9a-f]{32}', i) for i in ids), ids
    return ids


def fake_config(route, req):
    body = route.fetch().text().replace("apiKey: ''", "apiKey: 'test-key'").replace("projectId: ''", "projectId: 'mood-test'")
    route.fulfill(status=200, headers={'content-type': 'text/javascript'}, body=body)


# ---------- Hilfen ----------
class App:
    """Ein Gerät = eigener Browser-Kontext mit eigenem Speicher."""
    def __init__(self, browser, url, gh, color='light', fb=None):
        self.ctx = browser.new_context(viewport={'width': 390, 'height': 844}, color_scheme=color)
        self.ctx.route('https://api.github.com/**', gh.handle)
        if fb:
            self.ctx.route('**/js/config.js*', fake_config)
            for host in ('identitytoolkit', 'securetoken', 'firestore'):
                self.ctx.route(f'https://{host}.googleapis.com/**', fb.handle)
        self.pg = self.ctx.new_page()
        self.pg.set_default_timeout(10000)  # Fehlschläge schneller melden
        self.errors = []
        self.pg.on('pageerror', lambda e: self.errors.append(str(e)))
        self.pg.goto(url)
        self.pg.wait_for_timeout(600)

    def click(self, sel): self.pg.click(sel)
    def fill(self, sel, v): self.pg.fill(sel, v)
    def wait(self, ms=400): self.pg.wait_for_timeout(ms)
    def visible(self, sel): return self.pg.evaluate(f"!document.querySelector('{sel}').hidden")
    def text(self, sel): return self.pg.inner_text(sel)
    def entries(self): return sorted(self.pg.evaluate("Object.keys(JSON.parse(localStorage.getItem('mood10.v1')||'{\"entries\":{}}').entries)"))
    def skip_pin(self):
        if self.visible('#acct'): self.click('#acct [data-act="acskip"]'); self.wait(200)
        if self.visible('#lock'): self.click('[data-act="lskip"]')
    def settings(self, page=None):  # Einstellungen öffnen, bei Bedarf eine Unterseite
        self.click('header [data-act="settings"]')
        if page: self.click(f'[data-page="{page}"]')
    def close_settings(self):
        while self.pg.locator('.shead').count(): self.click('[data-act="back"]')
    def time(self, hm):  # Zeitrad öffnen, drehen, daneben tippen
        self.click('.twbtn')
        self.pg.evaluate("v=>document.querySelectorAll('.twcol').forEach((c,i)=>{c.scrollTop=(480+ +v[i])*40})", hm.split(':')); self.wait(150)
        self.pg.mouse.click(5, 80); self.wait(50)
        assert self.pg.input_value('#mdtime') == hm == self.text('.twbtn') and not self.pg.locator('.twcard').is_visible(), hm
    def account(self, mode, email, pw):  # Konto-Dialog ausfüllen
        if not self.visible('#acct'):
            self.settings('konto'); self.click('[data-act="kreg"]' if mode == 'register' else '[data-act="klogin"]')
        if self.pg.evaluate("document.querySelector('#aform').dataset.mode") != mode:
            self.click('#acct [data-act="acreg"]' if mode == 'register' else '#acct [data-act="aclogin"]')
        self.wait(200)  # Dialog fertig aufgebaut
        self.fill('#aemail', email); self.fill('#apw', pw)
        if mode == 'register': self.fill('#apw2', pw)
        self.click('#aform .btn'); self.wait(1500)
    def pin(self, p):
        for c in p: self.click(f'[data-pin="{c}"]')
        self.wait(350)
    def resume(self):  # App kommt aus dem Hintergrund zurück
        self.pg.evaluate("Object.defineProperty(document,'hidden',{value:false,configurable:true});document.dispatchEvent(new Event('visibilitychange'))")
        self.wait(2500)
    def background(self):
        self.pg.evaluate("Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'))")


# ---------- Tests ----------
def test_entry(b, url, gh):
    """Eintragen, Gründe, Eigenschaften mit Namen, Speichern nach Neuladen"""
    a = App(b, url, gh); a.skip_pin()
    a.click('[data-mood="3"]'); a.wait(100)
    assert a.visible('.why'), 'Gründe-Kasten fehlt bei schlechtem Tag'
    a.click('[data-rsn="Stress"]')
    a.click('[data-prop="Telefoniert"]'); a.wait(100)
    assert a.pg.evaluate("document.activeElement.id") == 'pnew', 'Namensfeld bekommt keinen Fokus'
    html = a.pg.evaluate("document.querySelector('#pnew').outerHTML").lower()
    assert 'type="search"' in html and 'neuer name' not in html, 'Safari bietet Kontaktdaten an'
    a.pg.keyboard.type('Lena, Max'); a.pg.keyboard.press('Enter'); a.pg.keyboard.press('Escape'); a.wait(800)
    assert 'Lena, Max' in a.text('[data-prop="Telefoniert"]')
    a.pg.reload(); a.wait(500)
    e = a.pg.evaluate("Object.values(JSON.parse(localStorage.getItem('mood10.v1')).entries)[0]")
    assert e['mood'] == 3 and e['reasons'] == ['Stress'] and e['who']['Telefoniert'] == 'Lena, Max', e
    a.click('[data-mood="9"]'); a.wait(700)
    e = a.pg.evaluate("Object.values(JSON.parse(localStorage.getItem('mood10.v1')).entries)[0]")
    assert e['reasons'] == [], 'Gründe bleiben beim Wechsel von schlecht zu gut stehen'
    return a


def test_people(b, url, gh):
    """Mit wem: Karte, Reihenfolge pro Aktivität, Alleine, neue Namen, Entfernen, alte Einstellungen"""
    a = App(b, url, gh); a.skip_pin()
    a.pg.evaluate("""()=>{const d={entries:{},settings:{v:3,who:['Telefoniert','Schach'],props:[{name:'X',items:['Telefoniert','Gym','Schach','Meins']}]}};
      const who=[{Telefoniert:'Mama, Lena'},{Telefoniert:'Mama'},{Gym:'allein'},{Gym:'Alleine'},{Gym:'Zoe, <b>X</b>'},{Schach:'A, B, C, D, E, F'}];
      who.forEach((w,i)=>{const k='2026-01-0'+(i+1);d.entries[k]={date:k,mood:7,reasons:[],props:Object.keys(w),who:w,energy:0,sleep:null,emotions:[],highlight:'',note:'',updated:1}});
      localStorage.setItem('mood10.v1',JSON.stringify(d))}""")
    a.pg.reload(); a.wait(500); a.skip_pin()
    names = lambda: a.pg.evaluate("[...document.querySelectorAll('#who [data-pers]')].map(e=>e.dataset.pers)")
    on = lambda: a.pg.evaluate("[...document.querySelectorAll('#who .on')].map(e=>e.dataset.pers)")
    is_open = lambda: a.pg.evaluate("document.body.classList.contains('picking')")
    entry = lambda: a.pg.evaluate("Object.values(JSON.parse(localStorage.getItem('mood10.v1')).entries).find(e=>e.date>'2026-01-09')")
    prop = lambda p: a.click(f'[data-prop="{p}"]' + (' .whos' if a.pg.locator(f'[data-prop="{p}"] .whos').count() else ''))  # an bzw. Karte öffnen
    pers = lambda n: a.click(f'[data-pers="{n}"]')
    a.click('[data-mood="8"]')
    s = a.pg.evaluate("import(document.querySelector('script[type=module]').src.replace('main.js','store.js')).then(m=>m.S.settings)")
    assert s['who'] == ['Telefoniert', 'Schach', 'Gym', 'Joggen', 'Spazieren'] and s['props'][0]['items'][-1] == 'Meins', s

    prop('Telefoniert'); a.wait(300)
    assert is_open() and names()[:2] == ['Mama', 'Lena'] and 'Alleine' not in names() and len(names()) == 5, names()
    assert a.pg.evaluate("document.activeElement.id") != 'pnew', 'Tastatur geht unnötig auf'
    a.click('[data-pact="all"]'); assert len(names()) == 10 and '<b>X</b>' in names(), names()
    pers('Zoe'); pers('Mama'); pers('Zoe')
    a.fill('#pnew', 'lena'); a.pg.keyboard.press('Enter')   # bekannter Name, andere Schreibweise
    assert not is_open(), 'Fertig-Taste schließt die Karte nicht'
    prop('Telefoniert'); a.wait(300)
    a.fill('#pnew', 'Tom'); a.pg.mouse.click(385, 100); a.wait(800)  # daneben getippt, ohne Enter
    assert not is_open() and entry()['who'] == {'Telefoniert': 'Mama, Lena, Tom'}, entry()
    assert 'Mama, Lena +1' in a.text('[data-prop="Telefoniert"]')

    prop('Gym'); a.wait(300)
    assert names()[0] == 'Alleine' and names().count('Alleine') == 1, names()  # am häufigsten alleine
    pers('Zoe'); pers('Alleine'); assert on() == ['Alleine'], on()
    pers('Zoe'); assert on() == ['Zoe'], on()
    pers('Alleine'); a.fill('#pnew', 'Kim'); a.background(); a.wait(100)       # App verlassen
    assert entry()['who']['Gym'] == 'Kim' and not is_open(), entry()

    prop('Schach'); a.wait(300)
    assert names()[0] == 'A' and names()[-1] == 'Alleine', names()             # noch nie alleine: ganz unten
    a.pg.locator('[data-prop="Schach"]').scroll_into_view_if_needed(); box = a.pg.locator('[data-prop="Schach"]').bounding_box()
    tap = lambda: (a.pg.mouse.click(box['x'] + 20, box['y'] + 19), a.wait(800))
    tap(); assert not is_open() and 'Schach' in entry()['props'], 'Tipp bei offener Karte darf nur schließen'
    tap()                                                                  # Karte zu: jetzt geht sie aus
    assert not is_open() and entry()['props'] == ['Telefoniert', 'Gym'], entry()
    prop('Gym'); a.wait(300); pers('Kim'); pers('Alleine'); a.pg.keyboard.press('Escape'); a.wait(800)
    assert entry()['who']['Gym'] == 'Alleine'
    a.click('nav [data-tab="statistik"]'); a.wait(300)
    people = a.text('.fold:has([data-sfold="personen"])')
    assert 'Mama' in people and 'Alleine' not in people, 'Alleine zählt als Person'
    return a


def test_people_press(b, url, gh):
    """Chip: Tipp schaltet aus, Tipp auf Namen/+ oder langes Drücken öffnet die Personen"""
    a = App(b, url, gh); a.skip_pin(); a.click('[data-mood="7"]')
    chip = '[data-prop="Gym"]'
    is_open = lambda: a.pg.evaluate("document.body.classList.contains('picking')")
    is_on = lambda: a.pg.evaluate(f"document.querySelector('{chip}').classList.contains('on')")
    word = lambda: a.pg.click(chip, position={'x': 18, 'y': 19})
    def hold(ms, dy=0):
        a.pg.locator(chip).scroll_into_view_if_needed(); r = a.pg.locator(chip).bounding_box()
        x, y = r['x'] + 18, r['y'] + 19
        a.pg.mouse.move(x, y); a.pg.mouse.down(); a.pg.mouse.move(x, y - dy); a.wait(ms); a.pg.mouse.up(); a.wait(300)
    close = lambda: (a.pg.keyboard.press('Escape'), a.wait(300))
    for p, alone in (('Gruppentreffen', 0), ('Spazieren', 1)):
        a.click(f'[data-prop="{p}"]'); a.wait(300)
        assert a.pg.locator('#who [data-pers="Alleine"]').count() == alone, p
        a.pg.keyboard.press('Escape'); a.wait(300)
    word(); a.wait(300); assert is_on() and is_open()
    a.fill('#pnew', 'Alex, Lukas'); a.pg.keyboard.press('Enter'); a.wait(300)
    word(); a.wait(300); assert not is_on() and not is_open(), 'Zweiter Tipp schaltet nicht aus'
    assert a.text(chip) == 'Gym'
    word(); a.wait(300); assert is_on() and 'Alex, Lukas' in a.text(chip), 'Namen nach Versehen weg'
    close(); a.click(chip + ' .whos'); a.wait(300); assert is_on() and is_open(), 'Tipp auf Namen öffnet nicht'
    close(); hold(700); assert is_on() and is_open(), 'Langes Drücken öffnet nicht'
    sel = lambda s: a.pg.evaluate(f"getComputedStyle(document.querySelector('{s}')).userSelect")
    assert sel('#whoback') == sel('body') == sel('#who') == 'none' and sel('#pnew') == sel('#nt') == 'text', 'Langes Drücken markiert die Seite'
    a.click('[data-pers="Alex"]'); a.click('[data-pers="Lukas"]')  # der nächste Tipp zählt wieder
    close(); assert a.text(chip + ' .whos') == '+'
    a.click(chip + ' .whos'); a.wait(300); assert is_open(); close()
    hold(700, dy=60); assert is_on() and not is_open(), 'Wischen zählt als langes Drücken'
    word(); a.wait(300); assert not is_on()
    hold(700); assert is_on() and is_open(), 'Langes Drücken schaltet nicht ein'
    close(); a.pg.click('[data-prop="Gelesen"]', delay=700); a.wait(200); assert not is_open()  # ohne "mit wem?" normal
    return a


def test_settings(b, url, gh):
    """Einstellungen als eigene Seite; Kategorien erstellen, umbenennen, füllen, löschen"""
    a = App(b, url, gh); a.skip_pin()
    props = lambda: a.pg.evaluate("JSON.parse(localStorage.getItem('mood10.v1')).settings.props")
    title = lambda: a.text('.shead h1')
    a.click('nav [data-tab="kalender"]'); a.settings()
    assert title() == 'Einstellungen' and a.pg.locator('nav').is_visible()
    for page in a.pg.evaluate("[...document.querySelectorAll('[data-page]')].map(e=>e.dataset.page)"):  # jede Unterseite und zurück
        a.click(f'[data-page="{page}"]'); assert title() != 'Einstellungen', page
        a.click('[data-act="back"]'); assert title() == 'Einstellungen', page
    a.click('[data-act="back"]'); assert a.pg.locator('.wk').count(), 'Zurück führt nicht zur vorherigen Ansicht'

    a.settings('eigenschaften')
    a.fill('[data-newcat] input', ' freizeit '); a.pg.keyboard.press('Enter'); assert 'gibt es schon' in a.text('#cmsg')
    a.fill('[data-newcat] input', 'Musik <b>'); a.pg.keyboard.press('Enter'); assert title() == 'Musik <b>'
    a.fill('form[data-add] input', 'Gitarre'); a.pg.keyboard.press('Enter')
    a.fill('[data-rename] input', 'Freizeit'); a.pg.keyboard.press('Enter'); assert 'gibt es schon' in a.text('#cmsg')
    a.fill('[data-rename] input', 'Hobbys'); a.pg.keyboard.press('Enter'); assert title() == 'Hobbys'
    assert props()[-1] == {'name': 'Hobbys', 'items': ['Gitarre']} and len(props()) == 7, props()
    a.close_settings(); a.click('nav [data-tab="heute"]')
    assert 'Hobbys' in a.text('#app'); a.click('[data-mood="7"]'); a.click('[data-prop="Gitarre"]'); a.wait(700)

    a.pg.reload(); a.wait(500); a.settings('eigenschaften'); a.click('[data-page="p6"]')
    a.click('[data-act="catdel"]'); assert len(props()) == 7, 'Löschen ohne Rückfrage'
    a.click('[data-act="catdel"]'); assert title() == 'Eigenschaften' and len(props()) == 6
    a.click('nav [data-tab="heute"]'); assert 'Hobbys' not in a.text('#app')
    a.click('nav [data-tab="tagebuch"]'); a.click('#jlist .jb'); assert 'Gitarre' in a.text('#jlist'), 'Gelöschte Kategorie ändert alte Tage'
    return a


def test_moments_detail(b, url, gh):
    """Über den Tag: nachtragen, Uhrzeit und Text ändern, löschen, auf anderes Gerät"""
    fb = FakeFirebase()
    a = App(b, url, gh, fb=fb); a.account('register', 'aaron@example.com', 'passwort123'); a.skip_pin()
    rows = lambda x: x.pg.evaluate("[...document.querySelectorAll('.day .line[data-mom]')].map(e=>[...e.children].map(c=>c.textContent))")
    a.click('[data-act="prev"]'); assert not a.pg.locator('.twbtn').count(), 'Nachtragen erst in der Detailansicht'
    a.click('[data-emo="Ruhig"]')                                       # noch ohne Bewertung: darf nicht verloren gehen
    a.fill('#mtext', 'Angefangen'); a.click('[data-act="moments"]')     # nicht abgeschickter Text kommt mit
    assert a.pg.input_value('#mdtext') == 'Angefangen'
    a.time('18:30'); a.click('#mdform .send')
    a.time('07:05'); a.fill('#mdtext', 'Früh <b>raus</b>'); a.click('#mdform .send'); assert a.pg.input_value('#mdtext') == ''
    assert rows(a) == [['07:05', 'Früh <b>raus</b>'], ['18:30', 'Angefangen']], rows(a)
    note = a.pg.evaluate("Object.values(JSON.parse(localStorage.getItem('mood10.v1')).notes).find(n=>n.text==='Angefangen')")
    d = a.pg.evaluate("t=>{const x=new Date(t);return [x.getFullYear(),x.getMonth()+1,x.getDate()].map(v=>String(v).padStart(2,'0')).join('-')}", note['t'])
    assert d == note['date'] and note['updated'] > note['t'], note      # liegt am bearbeiteten Tag
    # Rad: steht auf der bisherigen Zeit, Zeile antippen wählt sie, Escape schließt nur die Karte
    a.click('.day .line:nth-child(2)'); a.click('.twbtn'); a.wait(100)
    assert a.pg.evaluate("[...document.querySelectorAll('.twcol')].map(c=>c.scrollTop/40%c.dataset.n)") == [18, 30]
    a.click('[data-part="h"] .on + div'); a.wait(700); assert a.text('.twbtn') == '19:30', a.text('.twbtn')
    a.pg.keyboard.press('Escape'); assert a.pg.locator('#mdform').count() and not a.pg.locator('.twcard').is_visible()
    # Endlos: über 23/59 hinaus und unter 00, danach unbemerkt zurück in die Mitte
    spin = lambda part, rows: (a.pg.evaluate("([p,n])=>{document.querySelector(`[data-part=${p}]`).scrollTop+=n*40}", [part, rows]), a.wait(400))
    a.time('23:59'); a.click('.twbtn')
    spin('h', 1); spin('m', 1); assert a.text('.twbtn') == '00:00', a.text('.twbtn')
    spin('h', -1); spin('m', -1); assert a.text('.twbtn') == '23:59', a.text('.twbtn')
    for n in range(1, 13):                                               # 25 Runden, mehr als das Rad lang ist
        spin('m', 125)
        a.pg.wait_for_function("hm=>document.querySelector('.twbtn').textContent===hm", arg=f'23:{(59 + 125 * n) % 60:02d}', timeout=3000)
    assert a.text('.twbtn') == '23:59' and a.pg.evaluate("document.querySelector('[data-part=m]').scrollTop/40") < 700, a.text('.twbtn')
    a.pg.keyboard.press('Escape'); a.time('00:00'); a.click('[data-mact="cancel"]'); assert rows(a)[1][0] == '18:30'
    a.fill('#mdtext', 'Halb fertig'); a.click('.day .line:nth-child(1)'); assert a.pg.input_value('#mdtext') == 'Früh <b>raus</b>'
    a.time('20:00'); a.fill('#mdtext', 'Spät'); a.click('#mdform .send'); assert a.pg.input_value('#mdtext') == 'Halb fertig', 'Angefangener Moment weg'
    assert rows(a) == [['18:30', 'Angefangen'], ['20:00', 'Spät']], rows(a)
    a.click('[data-mact="back"]'); assert a.pg.input_value('#mtext') == 'Halb fertig'; a.fill('#mtext', '')
    assert a.pg.locator('#moments .line').count() == 2 and a.pg.locator('[data-emo="Ruhig"].on').count(), 'Eingaben unter Heute verloren'
    a.wait(3000)
    c = App(b, url, gh, fb=fb); c.account('login', 'aaron@example.com', 'passwort123'); c.skip_pin()
    c.click('[data-act="prev"]'); c.click('[data-act="moments"]'); assert rows(c) == [['18:30', 'Angefangen'], ['20:00', 'Spät']], rows(c)
    c.click('.day .line:nth-child(1)'); c.fill('#mdtext', 'Vom zweiten Gerät'); c.click('#mdform .send')
    c.click('.day .line:nth-child(2)'); c.click('[data-mact="del"]'); assert len(rows(c)) == 2; c.click('[data-mact="del"]'); assert len(rows(c)) == 1; c.wait(3000)
    a.click('[data-act="moments"]'); a.fill('#mdtext', 'Tippe gerade'); a.resume(); assert a.pg.input_value('#mdtext') == 'Tippe gerade', 'Synchronisierung stört beim Tippen'
    assert rows(a) == [['18:30', 'Vom zweiten Gerät']], rows(a)
    a.click('nav [data-tab="heute"]'); assert a.pg.locator('.dnav').count()
    return a, c


def test_feel(b, url, gh):
    """Moment mit Bewertung und Gefühlen: freiwillig, nur auf der Detailseite, ändern, Tagebuch, Backup, anderes Gerät"""
    fb = FakeFirebase(); a = App(b, url, gh, fb=fb); a.account('register', 'aaron@example.com', 'passwort123'); a.skip_pin(); ev = a.pg.evaluate
    notes = lambda x=a: [[n['text'], n.get('mood'), n.get('emotions')] for n in x.pg.evaluate("Object.values(JSON.parse(localStorage.getItem('mood10.v1')).notes).sort((a,b)=>a.t-b.t)")]
    pick = lambda: ev("[...document.querySelectorAll('.mfeel .on')].map(x=>x.textContent)")
    assert not a.pg.locator('.mfeel').count(); a.click('[data-act="moments"]'); assert not a.pg.locator('.fnums').count()
    a.fill('#mdtext', 'Ohne'); a.click('#mdform .send'); assert notes() == [['Ohne', None, None]], notes()
    a.fill('#mdtext', 'Mit'); a.click('.ftog'); a.click('[data-mmood="4"]'); a.click('[data-mmood="8"]'); a.click('[data-memo="Ruhig"]'); a.click('[data-memo="Dankbar"]')
    assert pick() == ['8', 'Ruhig', 'Dankbar'] and a.text('.ftog') == '8 · Ruhig, Dankbar' and a.pg.input_value('#mdtext') == 'Mit', pick()
    fits = lambda: ev("(q=>document.documentElement.scrollHeight<=innerHeight&&q('.mfeel').bottom<=q('nav').top&&q('.composer').bottom<=q('.mfeel').top+1)(s=>document.querySelector(s).getBoundingClientRect())")
    assert fits(); a.click('.day .line'); assert pick() == [] and not a.pg.locator('.fnums').count(); a.click('[data-mact="cancel"]')
    assert pick() == ['8', 'Ruhig', 'Dankbar'], 'Auswahl des neuen Moments weg'
    a.click('[data-mact="back"]'); a.click('[data-act="moments"]'); assert pick() == ['8', 'Ruhig', 'Dankbar'], 'Auswahl nach Zurück weg'
    a.click('#mdform .send'); assert notes()[1] == ['Mit', 8, ['Ruhig', 'Dankbar']] and pick() == [], (notes(), pick())
    assert ev("[...document.querySelectorAll('.day .feel')].map(x=>x.textContent)") == ['8 · Ruhig, Dankbar']
    # Ändern: Bewertung wegnehmen, Gefühl dazu; nur den Text ändern lässt den Rest stehen
    a.click('.day .line:nth-child(2)'); assert pick() == ['8', 'Ruhig', 'Dankbar'] and fits()
    a.click('[data-mmood="8"]'); a.click('[data-memo="Ruhig"]'); a.click('[data-memo="Stolz"]'); a.click('#mdform .send'); assert notes()[1] == ['Mit', None, ['Dankbar', 'Stolz']], notes()
    a.click('.day .line:nth-child(2)'); a.fill('#mdtext', 'Mit neu'); a.click('[data-mmood="3"]'); a.click('#mdform .send'); assert notes()[1] == ['Mit neu', 3, ['Dankbar', 'Stolz']], notes()
    a.pg.set_viewport_size({'width': 375, 'height': 620}); a.click('.day .line:nth-child(2)'); a.wait(100); assert fits(), 'Kleines Handy'
    a.click('[data-mact="cancel"]'); a.pg.set_viewport_size({'width': 390, 'height': 844})
    # "Heute" bleibt, wie es war. Tagebuch zeigt es im offenen Blatt, auf den Linien, und findet es
    a.click('[data-mact="back"]'); assert not a.pg.locator('.feel,.mfeel').count(); a.click('nav [data-tab="tagebuch"]'); a.fill('#q', 'stolz'); a.wait(150)
    assert '3 · Dankbar, Stolz' in a.text('#jlist .jt'); h = ev("[...document.querySelectorAll('#jlist .jt>span')].map(x=>x.getBoundingClientRect().height%30)"); assert all(min(x, 30 - x) < .05 for x in h), h
    a.settings('daten')
    with a.pg.expect_download() as dl: a.click('[data-act="backup"]')
    path = dl.value.path(); a.wait(2500)
    c = App(b, url, gh, fb=fb); c.account('login', 'aaron@example.com', 'passwort123'); c.skip_pin(); assert notes(c) == notes(), notes(c)
    d = App(b, url, gh); d.skip_pin(); d.settings('daten'); d.pg.set_input_files('#file', path); d.wait(500); assert notes(d) == notes(), notes(d)
    return a, c, d


def test_feel_only(b, url, gh):
    """Moment ohne Text: nur Bewertung und Gefühle als Schildchen, ohne Zettel"""
    a = App(b, url, gh); a.skip_pin(); ev = a.pg.evaluate
    notes = lambda x=a: [[n['text'], n.get('mood'), n.get('emotions')] for n in x.pg.evaluate("Object.values(JSON.parse(localStorage.getItem('mood10.v1')||'{}').notes||{}).sort((a,b)=>a.t-b.t)")]
    tg = lambda box='#moments': ev("s=>[...document.querySelectorAll(s+' .tg')].map(x=>x.textContent)", box)
    a.click('[data-act="moments"]'); a.click('#mdform .send'); assert notes() == [], 'Ganz leer darf nichts entstehen'
    a.click('.ftog'); a.click('[data-mmood="8"]'); a.click('[data-memo="Ruhig"]')
    a.click('[data-mact="back"]'); a.click('[data-act="moments"]'); assert a.text('.ftog') == '8 · Ruhig', 'Auswahl ohne Text nach Zurück weg'
    a.click('#mdform .send'); assert notes() == [['', 8, ['Ruhig']]] and tg() == ['8', 'Ruhig'] and not a.pg.locator('#moments .torn').count(), (notes(), tg())
    assert ev("document.activeElement.id") != 'mdtext', 'Tastatur geht unnötig auf'
    a.fill('#mdtext', 'Mit Text'); a.click('#mdform .send'); assert a.pg.locator('#moments .torn').count() == 1
    a.click('.ftog'); a.click('[data-memo="Müde"]'); a.click('#mdform .send'); assert tg() == ['8', 'Ruhig', 'Müde']
    # Punkte der Zeitleiste sitzen auf der Mitte der Schildchen
    off = ev("[...document.querySelectorAll('#moments .line:has(.tg)')].map(l=>{const r=l.querySelector('.tg').getBoundingClientRect();return Math.abs(r.top+r.height/2-l.getBoundingClientRect().top-33)})"); assert max(off) < 2, off
    # Text nachtragen macht einen Zettel daraus und wieder zurück; alles wegnehmen speichert nicht
    a.click('.day .line:nth-child(3)'); a.fill('#mdtext', 'Text dazu'); a.click('#mdform .send'); assert notes()[2] == ['Text dazu', None, ['Müde']] and a.pg.locator('#moments .torn').count() == 2
    a.click('.day .line:nth-child(3)'); a.fill('#mdtext', ''); a.click('#mdform .send'); assert notes()[2] == ['', None, ['Müde']]
    a.click('.day .line:nth-child(3)'); a.click('[data-memo="Müde"]'); a.click('#mdform .send'); assert notes()[2] == ['', None, ['Müde']]; a.click('[data-mact="cancel"]')
    # "Heute", Tagebuch (auf den Linien), Backup
    a.click('[data-mact="back"]'); assert tg() == ['8', 'Ruhig', 'Müde']; a.click('#moments .line:first-child'); a.click('[data-ndel]'); a.wait(100); assert tg() == ['Müde']
    a.click('nav [data-tab="tagebuch"]'); a.click('#jlist .jb'); assert tg('.jt') == ['Müde']
    h = ev("[...document.querySelectorAll('#jlist .jt>span')].map(x=>x.getBoundingClientRect().height%30)"); assert all(min(x, 30 - x) < .05 for x in h), h
    a.settings('daten')
    with a.pg.expect_download() as dl: a.click('[data-act="backup"]')
    d = App(b, url, gh); d.skip_pin(); d.settings('daten'); d.pg.set_input_files('#file', dl.value.path()); d.wait(500); assert notes(d) == notes(), notes(d)
    return a, d


def test_people_kept(b, url, gh):
    """Personen bleiben nach dem Abwählen, auf anderen Geräten und bis man sie entfernt"""
    fb = FakeFirebase()
    a = App(b, url, gh, fb=fb); a.account('register', 'aaron@example.com', 'passwort123'); a.skip_pin()
    names = lambda x: x.pg.evaluate("[...document.querySelectorAll('#who [data-pers]')].map(e=>e.dataset.pers)")
    who = '[data-prop="Mit Freunden getroffen"]'
    # Auch ohne Bewertung: eintippen, fertig, beide abwählen, neu öffnen
    a.click(who); a.wait(300); a.pg.keyboard.type('Alex, Lukas'); a.pg.keyboard.press('Enter'); a.wait(300)
    assert not a.pg.evaluate("document.body.classList.contains('picking')") and 'Alex, Lukas' in a.text(who)
    a.click(who + ' .whos'); a.wait(300); a.click('[data-pers="Alex"]'); a.click('[data-pers="Lukas"]'); a.pg.keyboard.press('Escape'); a.wait(300)
    a.click(who + ' .whos'); a.wait(300); assert sorted(names(a)) == ['Alex', 'Lukas'], names(a)
    a.fill('#pnew', 'Tom'); a.pg.keyboard.press('Enter'); a.wait(300)
    a.pg.reload(); a.wait(500); assert 'Tom' in a.text(who)                 # Entwurf ohne Bewertung bleibt
    a.click(who + ' .whos'); a.wait(300)
    assert sorted(names(a)) == ['Alex', 'Lukas', 'Tom'], names(a)
    a.click('[data-pers="Tom"]')
    a.pg.keyboard.press('Escape'); a.wait(3000)
    c = App(b, url, gh, fb=fb); c.account('login', 'aaron@example.com', 'passwort123'); c.skip_pin()
    assert c.pg.locator(who + '.on').count() == 1, 'Tag ohne Bewertung kommt nicht an'
    c.click(who + ' .whos'); c.wait(300); assert sorted(names(c)) == ['Alex', 'Lukas', 'Tom'], names(c)
    c.pg.keyboard.press('Escape'); c.wait(300)
    c.settings('personen'); c.click('[data-forget="Tom"]'); c.close_settings(); c.wait(3000)
    a.resume(); a.click(who + ' .whos'); a.wait(300)
    assert sorted(names(a)) == ['Alex', 'Lukas'], names(a)
    a.pg.keyboard.press('Escape'); a.settings('konto'); a.click('[data-act="klogout"]'); a.click('[data-act="klogout"]'); a.wait(1500)
    assert a.pg.evaluate("JSON.parse(localStorage.getItem('mood10.v1')).people") == {}, 'Personen bleiben nach dem Abmelden'
    return a, c


def test_views(b, url, gh):
    """Kalender, Statistik, Tagebuch mit vielen Einträgen, hell und dunkel"""
    for color in ('light', 'dark'):
        a = App(b, url, gh, color); a.skip_pin()
        a.pg.evaluate("""()=>{const d={entries:{},deleted:{},settings:null};const t=new Date();
          for(let i=0;i<60;i++){const x=new Date(t);x.setDate(t.getDate()-i);const k=x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');
          const m=1+(i*7)%10;d.entries[k]={date:k,mood:m,reasons:m<=4?['Stress']:m>=8?['Gelacht']:[],props:i%2?['Gym']:['Schule','Telefoniert'],who:i%2?{}:{Telefoniert:'Lena'},energy:1+i%5,sleep:5+i%5,emotions:['Ruhig'],highlight:i%3?'':'Kino',note:'Notiz <b>fett</b>',updated:1}}
          delete d.settings;localStorage.setItem('mood10.v1',JSON.stringify(d))}""")
        a.pg.reload(); a.wait(500); a.skip_pin()
        for tab in ('kalender', 'statistik', 'tagebuch'):
            a.click(f'nav [data-tab="{tab}"]'); a.wait(300)
        assert '<b>fett</b>' in a.text('#jlist'), 'Notiz wird nicht als reiner Text angezeigt'
        assert 'Kino' not in a.text('#jlist'), 'Highlight wird noch angezeigt'
        assert 'Stress' not in a.text('#jlist') and 'Gelacht' not in a.text('#jlist'), 'Zugeklappte Blätter zeigen nur wenig'
        a.click('#jlist .jb'); assert a.pg.locator('#jlist .jday.open').count() == 1 and 'Ruhig' in a.text('#jlist .open')
        a.click('#jlist .jb'); assert not a.pg.locator('#jlist .open').count(); a.click('#jlist .jb')
        a.click('#jlist .jedit'); a.wait(200)
        assert 'Highlight' not in a.text('#app') and 'Tagebucheintrag' in a.text('#app')
        a.click('[data-energy="5"]'); a.wait(700)  # alter Text bleibt beim Bearbeiten gespeichert
        assert a.pg.evaluate("Object.values(JSON.parse(localStorage.getItem('mood10.v1')).entries).filter(e=>e.highlight==='Kino').length") == 20
        a.click('nav [data-tab="tagebuch"]'); a.wait(200)
        a.fill('#q', 'Lena'); a.wait(200)
        assert a.pg.evaluate("document.querySelectorAll('#jlist .jday').length") == 30
        a.click('nav [data-tab="statistik"]'); a.wait(300)
        a.click('[data-sfold="verlauf"]'); a.click('[data-range="30"]'); a.wait(200)
        assert a.pg.evaluate("document.querySelectorAll('#chart circle').length") == 30
        assert not a.errors, a.errors
    return a


def test_stats(b, url, gh):
    """Statistik: mit gegen ohne, Personen, Paare, neue Eigenschaften, Zufall, zu wenig Tage, auf- und zuklappen"""
    a = App(b, url, gh); a.skip_pin(); ev = a.pg.evaluate
    # 40 Tage: Telefonat mit Lena 8, mit Max 5, ohne Telefonat 5 oder 6. Gym und Gelernt immer zusammen. "Neu" erst seit 3 Tagen.
    ev("""()=>{const d={entries:{},deleted:{}},t=new Date(),name='A"<b>x';
      for(let i=0;i<40;i++){const x=new Date(t.getFullYear(),t.getMonth(),t.getDate()-i);const k=x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');
      const l=i%5==0,m=i%5==2,g=i%4==1,p=['Schule',...(l||m?['Telefoniert']:[]),...(g?['Gym','Gelernt']:[]),...(i==2||i==0?['Neu']:[])];
      d.entries[k]={date:k,mood:l?8:m?5:5+i%2,reasons:[],props:p,who:l?{Telefoniert:'Lena'}:m?{Telefoniert:'Max'+(i==2?', '+name:'')}:{},emotions:[l?'Ruhig':'Müde'],note:'',updated:1}}
      const y=new Date(t.getFullYear(),t.getMonth(),t.getDate()-45),k=y.getFullYear()+'-'+String(y.getMonth()+1).padStart(2,'0')+'-'+String(y.getDate()).padStart(2,'0');
      d.entries[k]={date:k,mood:1,reasons:[],props:[],who:{},emotions:[],note:'nur Text',updated:1};
      localStorage.setItem('mood10.v1',JSON.stringify(d))}""")
    a.pg.reload(); a.wait(500); a.skip_pin(); a.click('nav [data-tab="statistik"]')
    fold = lambda i: a.click(f'[data-sfold="{i}"]')
    order = ev("[...document.querySelectorAll('.fold .fh')].map(e=>e.dataset.sfold)")
    assert order[:4] == ['personen', 'oft', 'gut', 'paare'] and a.pg.locator('.fold.open').count() == 1, order
    row = lambda i: ev("i=>document.querySelector(`[data-sfold=\"${i}\"]`).innerText.replace(/\\s+/g,' ')", i)
    assert 'Ø 8,0' in row('personen|n:Lena') and 'deutlich' in row('personen|n:Lena'), row('personen|n:Lena')
    assert 'A"<b>x' in a.text('#app') and '4 Tage' in a.text('.strow:has-text("<b>x") small'), 'Name mit Sonderzeichen'
    fold('personen|n:Lena'); card = a.text('.scard')
    vals = ev("[...document.querySelectorAll('.scard .bar')].map(e=>[e.children[0].innerText,e.children[2].innerText.replace(/\\s+/g,' ')])")
    assert vals[:2] == [['mit Lena', '8,0 8 Tage'], ['ohne Lena', '5,4 28 Tage']], vals  # 4 Tage vor dem ersten Mal zählen nicht
    # "gar nicht" zählt nur Tage, an denen Eigenschaften eingetragen sind (nicht den Tag nur mit Text)
    assert vals[2:5] == [['mit Lena', '8,0 8 Tage'], ['mit anderen', '5,0 8 Tage'], ['gar nicht', '5,5 22 Tage']], vals
    assert 'Lena gegen andere: deutlich, +3,0' in card and 'Tag davor und danach' in card and 'Ruhig' in card, card
    # Personen gleich hier aus- und wieder einblenden. Bleibt nach dem Neuladen, Einträge ändern sich nicht
    part = lambda: a.text('.fold:has([data-sfold="personen"])'); fold('personen|n:Lena'); was = ev("JSON.stringify(JSON.parse(localStorage.getItem('mood10.v1')).entries)")
    fold('personen#edit'); a.click('[data-shide="Max"]'); a.click('[data-shide*="<b>x"]')
    assert ev("[...document.querySelectorAll('[data-shide]')].map(e=>e.dataset.shide)")[1:] == ['Max', 'A"<b>x'], 'Zeilen springen beim Tippen'
    fold('personen#edit'); assert 'Max' not in part() and 'Lena' in part() and '2 ausgeblendet' in part() and '1 Person,' in part(), part()
    a.pg.reload(); a.wait(500); a.skip_pin(); a.click('nav [data-tab="statistik"]'); assert 'Max' not in part() and 'Lena' in part(), part()
    # Ausgeblendete ansehen, ohne sie wieder einzublenden
    fold('personen#weg'); fold('personen|n:Max'); assert 'mit Max' in a.text('.scard') and '2 ausgeblendet' in part(); fold('personen|n:Max'); fold('personen#weg')
    fold('personen#edit'); a.click('[data-shide="Lena"]'); assert 'alle ausgeblendet' in part(), part()
    a.click('nav [data-tab="heute"]'); a.click('nav [data-tab="statistik"]'); assert '3 ausgeblendet' in part() and not a.pg.locator('[data-shide]').count()
    fold('personen#edit')
    for x in ('="Lena"', '="Max"', '*="<b>x"'): a.click(f'[data-shide{x}]')
    fold('personen#edit'); assert 'ausgeblendet' not in part() and 'Ø 8,0' in row('personen|n:Lena'), part()
    # Eigenschaften genauso, gilt in allen Abschnitten
    fold('gut'); fold('gut#edit'); a.click('[data-shide="p:Telefoniert"]'); a.click('[data-shide="p:Gym"]'); fold('gut#edit')
    assert not a.pg.locator('[data-sfold="gut|p:Telefoniert"]').count() and 'noch keine festen Paare' in row('paare'), row('paare')
    fold('gut#weg'); fold('gut|p:Telefoniert'); assert 'Mit wem' in a.text('.scard'); fold('gut'); fold('oft')
    assert not a.pg.locator('[data-sfold="oft|p:Gym"]').count() and '2 ausgeblendet' in a.text('.fold:has([data-sfold="oft"])')
    fold('oft#edit'); a.click('[data-shide="p:Telefoniert"]'); a.click('[data-shide="p:Gym"]'); fold('oft#edit'); assert a.pg.locator('[data-sfold="oft|p:Gym"]').count() == 1
    fold('oft'); fold('gut'); fold('gut|p:Telefoniert'); fold('gut')
    assert ev("JSON.stringify(JSON.parse(localStorage.getItem('mood10.v1')).entries)") == was
    fold('personen'); assert not a.pg.locator('.scard').count()
    fold('oft'); assert '7,0×' in row('oft|p:Schule') and 'In diesem Zeitraum nie' in a.text('#app') and 'Nicht mehr in der Liste' in a.text('#app')
    fold('oft|p:Neu'); assert 'ohne\n6,0\n1 Tag' in a.text('.scard'), 'Neue Eigenschaft: Tage davor zählen nicht als ohne ' + a.text('.scard')
    fold('oft'); fold('gut'); t = a.text('.fold.open')
    assert 'Telefoniert' in row('gut|p:Telefoniert') and 'Neu (noch 3 Tage)' in t and 'Schule (noch 5 Tage ohne)' in t, t
    assert a.pg.locator('[data-sfold="gut|p:Gym"]').count() == 0 and 'Gym' in t, 'Zufall wird als Zusammenhang gezeigt'
    fold('gut'); fold('paare'); pr = a.pg.locator('[data-sfold^="paare|"]'); assert pr.count() == 1, pr.count()
    pr.click(); assert 'lässt sich noch nicht sagen' in a.text('.scard')
    # Bleibt offen beim Zeitraumwechsel, Einstellungen von hier erreichbar, nichts ragt hinaus
    a.click('[data-range="0"]'); assert a.pg.locator('.scard').count() == 1
    for i in order[4:]: fold(i)
    fold('oft'); fold('oft|p:Gym'); assert ev("document.documentElement.scrollWidth") == 390
    a.click('.fold [data-act="settings"]'); assert a.pg.locator('.shead').count()
    return a


def test_pin(b, url, gh):
    """PIN festlegen, entsperren, falsche PIN, Sperre beim Verlassen, ausschalten"""
    a = App(b, url, gh)
    if a.visible('#acct'): a.click('#acct [data-act="acskip"]'); a.wait(200)  # Konto erst später
    assert a.text('#lt') == 'Neue PIN festlegen'
    a.pin('1234'); assert a.text('#lt') == 'PIN wiederholen'
    a.pin('1234'); assert not a.visible('#lock')
    a.click('[data-mood="6"]'); a.wait(700)
    a.pg.reload(); a.wait(500)
    assert a.visible('#lock') and a.text('#lt') == 'PIN eingeben'
    assert re.fullmatch(r'Version \d{8}-\d+', a.text('#lver')), a.text('#lver')
    a.pin('9999'); assert a.text('#lm') == 'Falsche PIN'
    a.pin('1234'); assert not a.visible('#lock')
    a.background(); assert a.visible('#lock'), 'Keine Sperre beim Verlassen'
    a.resume(); a.pin('1234')
    a.settings('pin'); a.click('[data-act="pinoff"]'); a.pin('1234')
    assert a.pg.evaluate("localStorage.getItem('mood10.pin')") is None
    assert a.entries(), 'Eintrag verloren'
    return a


def test_lock_bar(b, url, gh):
    """Sperre ohne festes Vollbild (sonst schwarzer Balken auf dem iPhone), danach dieselbe Stelle"""
    a = App(b, url, gh)
    if a.visible('#acct'): a.click('#acct [data-act="acskip"]'); a.wait(200)
    a.pin('1234'); a.pin('1234')
    a.pg.evaluate("scrollTo(0, 500)"); a.wait(100)
    a.pg.emulate_media(color_scheme='dark'); a.background(); a.wait(100); a.pg.emulate_media(color_scheme='light'); a.wait(100)
    fixed = a.pg.evaluate("[...document.querySelectorAll('body *')].filter(e=>e.getClientRects().length&&/fixed|sticky/.test(getComputedStyle(e).position)).map(e=>e.id||e.tagName)")
    assert fixed == [], fixed
    box = a.pg.evaluate("(r=>[r.top,r.left,r.width,r.height>=innerHeight,scrollY])(document.querySelector('#lock').getBoundingClientRect())")
    assert box == [0, 0, 390, True, 0], box
    # Vorschaubild im anderen Design: im Hintergrund darf sich nichts umstellen
    look = lambda: a.pg.evaluate("[document.querySelector('meta[name=theme-color]').content, getComputedStyle(document.documentElement).backgroundColor]")
    light, dark = ['#f1e8d9', 'rgb(241, 232, 217)'], ['#231c17', 'rgb(35, 28, 23)']
    a.pg.emulate_media(color_scheme='dark'); a.wait(500); assert look() == light, look()
    a.pg.emulate_media(color_scheme='light')
    a.pg.evaluate("window.seen=[];new MutationObserver(()=>seen.push(document.querySelector('meta[name=theme-color]').content)).observe(document.querySelector('meta[name=theme-color]'),{attributes:true})")
    a.resume(); assert look() == light and '#f1e8d8' in a.pg.evaluate('seen'), 'Farbe wird beim Zurückkommen nicht neu gemeldet'
    a.pg.emulate_media(color_scheme='dark'); a.wait(500); assert look() == dark, look()   # echter Wechsel, App offen
    a.background(); a.pg.emulate_media(color_scheme='light'); a.wait(400); assert look() == dark
    a.resume(); assert look() == light, look()                                          # Wechsel, während sie zu war
    a.pin('1234'); assert a.pg.evaluate("scrollY") == 500, 'Nach dem Entsperren an anderer Stelle'
    # Querformat: Tasten bleiben per Scrollen erreichbar
    a.pg.set_viewport_size({'width': 700, 'height': 360}); a.background(); a.wait(100); a.pin('1204'); assert a.text('#lm') == 'Falsche PIN'
    a.pin('1234'); assert not a.visible('#lock')
    return a


def test_pin_forgot_clears_sync(b, url, gh):
    """'PIN vergessen' meldet auch vom Konto ab, sonst kämen die Einträge ohne Passwort zurück"""
    a = App(b, url, gh)
    a.pg.evaluate("localStorage.setItem('mood10.session',JSON.stringify({uid:'u1',email:'x',idToken:'t',refreshToken:'r',exp:0}));localStorage.setItem('mood10.pin',JSON.stringify({salt:'s',hash:'h'}))")
    a.pg.reload(); a.wait(400)
    a.click('[data-act="lforgot"]'); a.click('[data-act="lwipe"]'); a.click('[data-act="lwipe"]'); a.wait(600)
    assert a.pg.evaluate("localStorage.getItem('mood10.session')") is None
    return a


def test_account(b, url, gh):
    """Konto erstellen, zweites Gerät, Einträge, Löschungen und Einstellungen in beide Richtungen"""
    fb = FakeFirebase()
    a = App(b, url, gh, fb=fb); a.skip_pin()
    a.click('[data-mood="8"]'); a.wait(700)
    a.account('register', 'aaron@example.com', 'passwort123')
    assert not a.visible('#acct'), a.text('#amsg')
    a.wait(2500)
    assert len(sealed(fb)) == 2, fb.docs  # Eintrag und Einstellungen
    c = App(b, url, gh, fb=fb)
    assert c.visible('#acct') and c.pg.evaluate("document.querySelector('#aform').dataset.mode") == 'login'
    c.fill('#aemail', 'aaron@example.com'); c.fill('#apw', 'falsch'); c.click('#aform .btn'); c.wait(800)
    assert c.text('#amsg') == 'E-Mail oder Passwort stimmt nicht.'
    c.fill('#apw', 'passwort123'); c.click('#aform .btn'); c.wait(2500)
    assert c.entries() == a.entries(), (c.entries(), a.entries())
    c.skip_pin(); c.click('[data-act="prev"]'); c.click('[data-mood="2"]'); c.wait(3500)
    a.resume(); assert len(a.entries()) == 2, 'Neuer Eintrag kommt nicht an'
    a.close_settings()
    a.click('[data-act="prev"]'); a.click('[data-act="del"]'); a.click('[data-act="del"]'); a.wait(3500)
    c.resume(); assert len(c.entries()) == 1, 'Löschung kommt nicht an'
    a.settings('eigenschaften'); a.click('[data-page="p0"]'); a.fill('form[data-add="p0"] input', 'Nachhilfe'); a.pg.press('form[data-add="p0"] input', 'Enter'); a.wait(3500)
    c.resume(); assert 'Nachhilfe' in c.pg.evaluate("JSON.parse(localStorage.getItem('mood10.v1')).settings.props[0].items"), 'Einstellungen kommen nicht an'
    assert 'ok' in a.pg.evaluate("document.getElementById('sdot').className")
    return a, c


def test_accounts_separate(b, url, gh):
    """Abmelden löscht lokale Daten, ein anderes Konto sieht nichts davon"""
    fb = FakeFirebase()
    a = App(b, url, gh, fb=fb); a.skip_pin()
    a.click('[data-mood="5"]'); a.wait(700)
    a.account('register', 'aaron@example.com', 'passwort123'); a.wait(1500)
    a.settings('konto'); a.click('[data-act="klogout"]'); a.click('[data-act="klogout"]'); a.wait(1500)
    assert a.entries() == [], 'Einträge bleiben nach dem Abmelden auf dem Gerät'
    a.account('register', 'simon@example.com', 'passwort456'); a.wait(1500)
    assert a.entries() == [] and len(sealed(fb, 'u2')) <= 1, 'Einträge des ersten Kontos landen im zweiten'
    a.settings('konto'); a.click('[data-act="klogout"]'); a.click('[data-act="klogout"]'); a.wait(1500)
    a.account('login', 'aaron@example.com', 'passwort123'); a.wait(1500)
    assert len(a.entries()) == 1, 'Eigene Einträge kommen nach erneuter Anmeldung nicht zurück'
    return a


def test_reset_and_password(b, url, gh):
    """Passwort-Zurücksetzen per E-Mail, Passwort ändern, Konto löschen"""
    fb = FakeFirebase()
    a = App(b, url, gh, fb=fb); a.skip_pin()
    a.account('register', 'aaron@example.com', 'passwort123')
    a.close_settings()
    c = App(b, url, gh, fb=fb)
    c.click('#acct [data-act="acreset"]'); c.fill('#aemail', 'aaron@example.com'); c.click('#aform .btn'); c.wait(800)
    assert fb.resets == ['aaron@example.com'] and 'E-Mail ist unterwegs' in c.text('#acct')
    a.settings('konto'); a.click('[data-act="kchpw"]')
    a.fill('#kpw', 'passwort123'); a.fill('#kpw1', 'neuesPasswort'); a.fill('#kpw2', 'neuesPasswort'); a.click('#kform .btn'); a.wait(1200)
    assert fb.users['aaron@example.com']['pw'] == 'neuesPasswort', a.text('#kmsg')
    a.click('[data-act="kdelete"]'); a.fill('#kpw', 'neuesPasswort'); a.click('#kform .btn'); a.click('#kform .btn'); a.wait(1500)
    assert 'aaron@example.com' not in fb.users and not fb.docs.get('u1')
    return a, c


def test_legacy_move(b, url, gh):
    """Umzug: Einträge aus dem alten GitHub-Speicher landen beim Anmelden im Konto"""
    fb = FakeFirebase()
    a = App(b, url, gh, fb=fb); a.skip_pin()
    a.pg.evaluate("""async(tok)=>{
      const b64=u=>{let s='';for(const x of new Uint8Array(u))s+=String.fromCharCode(x);return btoa(s)};
      const k=await crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt','decrypt']);
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const data={v:1,entries:{'2026-11-30':{date:'2026-11-30',mood:9,reasons:[],props:[],who:{},energy:0,sleep:null,emotions:[],highlight:'alt',note:'',updated:5}},deleted:{},settings:null,setTs:0};
      const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},k,new TextEncoder().encode(JSON.stringify(data)));
      await fetch('https://api.github.com/repos/ronaldmcdonald914/mood-daten/contents/data.json',{method:'PUT',headers:{Authorization:'Bearer '+tok},body:JSON.stringify({message:'x',content:btoa(JSON.stringify({iv:b64(iv),ct:b64(ct)}))})});
      localStorage.setItem('mood10.sync',JSON.stringify({repo:'mood-daten',token:tok,key:b64(await crypto.subtle.exportKey('raw',k))}));
    }""", TOKEN)
    a.account('register', 'aaron@example.com', 'passwort123'); a.wait(1500)
    assert '2026-11-30' in a.entries() and len(sealed(fb)) == 2, fb.docs
    assert a.pg.evaluate("localStorage.getItem('mood10.sync')") is None
    return a


def test_moments(b, url, gh):
    """Momente über den Tag: senden, Zeitleiste im Tagebuch, löschen, auf anderes Gerät"""
    fb = FakeFirebase()
    a = App(b, url, gh, fb=fb); a.skip_pin()
    a.account('register', 'aaron@example.com', 'passwort123'); a.skip_pin()
    a.close_settings()
    a.fill('#mtext', 'Kaffee mit Lena'); a.click('#mform .send'); a.wait(100)
    assert a.pg.evaluate("document.activeElement.id") == 'mtext', 'Eingabefeld verliert den Fokus'
    a.fill('#mtext', 'Mathe-Klausur <geschafft>'); a.click('#mform .send'); a.wait(200)
    texts = a.pg.evaluate("[...document.querySelectorAll('#moments .bt')].map(x=>x.textContent)")
    assert texts == ['Kaffee mit Lena', 'Mathe-Klausur <geschafft>'], texts
    a.click('nav [data-tab="tagebuch"]'); a.wait(200)
    # Momente erst im aufgeklappten Blatt
    assert 'Noch nicht bewertet · 2 Momente' in a.text('#jlist') and not a.pg.locator('#jlist .jt').count()
    a.click('#jlist .jb'); assert a.pg.locator('#jlist .jt time').count() == 2
    # Jede Zeile genau so hoch wie der Linienabstand, sonst wandert die Schrift nach unten über die Linien
    off = a.pg.evaluate("[...document.querySelectorAll('#jlist .jt>span')].map(x=>x.getBoundingClientRect().height%30)")
    assert all(min(h, 30 - h) < .05 for h in off), off
    a.click('#jlist .jb')
    a.fill('#q', 'klausur'); a.wait(150)
    assert a.pg.evaluate("document.querySelectorAll('#jlist .jday').length") == 1
    assert 'geschafft' in a.text('#jlist .jt'), 'Treffer in einem Moment muss zu sehen sein'
    a.click('#jlist .jb'); assert not a.pg.locator('#jlist .jt').count(); a.click('#jlist .jb')
    a.click('#jlist .jedit'); a.wait(200)
    a.click('#moments .line'); a.click('#moments [data-ndel]'); a.wait(3000)
    assert a.pg.evaluate("document.querySelectorAll('#moments .line').length") == 1
    c = App(b, url, gh, fb=fb)
    c.fill('#aemail', 'aaron@example.com'); c.fill('#apw', 'passwort123'); c.click('#aform .btn'); c.wait(2500); c.skip_pin()
    texts = c.pg.evaluate("[...document.querySelectorAll('#moments .bt')].map(x=>x.textContent)")
    assert texts == ['Mathe-Klausur <geschafft>'], texts
    return a, c


def test_notebook(b, url, gh):
    """Notizbuch: Entwurf ohne Bewertung bleibt, Text auf den Linien, Lineal schieben, Kopfzeile deckend"""
    fb = FakeFirebase(); a = App(b, url, gh, fb=fb); a.skip_pin()
    ev = a.pg.evaluate; stored = lambda: ev("Object.values(JSON.parse(localStorage.getItem('mood10.v1')||'{\"entries\":{}}').entries)[0]")
    left = lambda: ev("Math.round(document.querySelector('.rscroll').scrollLeft/62)+1")
    order = ev("['#nt','#moments','.rscroll','[data-prop]'].map(s=>document.querySelector(s).getBoundingClientRect().top)")
    assert order == sorted(order), order
    # iPad: Fensterlicht geht über die ganze Breite
    a.pg.set_viewport_size({'width': 1024, 'height': 1366}); w = ev("[getComputedStyle(document.body).backgroundSize, document.body.clientWidth, document.body.clientHeight>=innerHeight]")
    assert w[0].startswith('100% ') and w[1:] == [1024, True], w
    assert ev("[document.querySelector('header').offsetWidth, document.querySelector('header b').getBoundingClientRect().left-document.querySelector('.dnav').getBoundingClientRect().left]") == [1024, 0], 'Kopfzeile nicht über die ganze Breite'
    a.pg.set_viewport_size({'width': 390, 'height': 844})
    # Schreiben vor dem Bewerten: übersteht Ansichtswechsel und Neuladen
    long = 'Langer Text, der umbricht. ' * 14
    a.fill('#nt', long); a.click('[data-prop="Gelesen"]'); a.click('nav [data-tab="kalender"]'); a.click('nav [data-tab="heute"]')
    assert a.pg.input_value('#nt') == long; a.pg.reload(); a.wait(500)
    assert a.pg.input_value('#nt') == long and a.pg.locator('[data-prop="Gelesen"].on').count() and a.entries() == []
    n = ev("(e=>[e.scrollHeight-e.clientHeight,e.clientHeight%34])(document.querySelector('#nt'))")
    assert n == [0, 0], n                                                    # nichts abgeschnitten, ganze Zeilen
    # Ohne Momente kein Punkt und kein Einzug, nach der ersten Nachricht schon (und nach dem Löschen wieder nicht)
    bare = lambda: ev("[getComputedStyle(document.querySelector('.composer'),'::after').display=='none', Math.round(document.querySelector('.composer .scrap').getBoundingClientRect().left-document.querySelector('.book').getBoundingClientRect().left)]")
    assert bare() == [True, 0], bare()
    a.fill('#mtext', 'Kurz'); a.click('#mform .send'); a.wait(100); assert bare()[0] is False and bare()[1] > 40, bare()
    a.click('#moments .line'); a.click('#moments [data-ndel]'); a.wait(100); assert bare() == [True, 0], bare()
    a.fill('#mtext', 'Erster Moment, der ziemlich lang ist und umbricht'); a.click('#mform .send'); a.wait(100)
    # Text sitzt auf den Linien: Notizbuch ab dem Innenabstand, Schnipsel ab 16 px
    off = ev("[(document.querySelector('#nt').getBoundingClientRect().top-document.querySelector('.book').getBoundingClientRect().top-10)%34,document.querySelector('.line .bt').offsetTop-16,document.querySelector('#mform .grow').offsetTop-16]")
    assert max(abs(x) for x in off) < .1, off
    a.fill('#mtext', 'Zweiter'); a.click('#mform .send'); a.wait(100)
    # Zeitleiste: Punkte untereinander, Linie reicht bis zum nächsten Punkt, Risse bleiben beim Neuzeichnen gleich
    tl = ev("""[...document.querySelectorAll('.snips .line')].map(l=>{const r=l.getBoundingClientRect(),d=getComputedStyle(l,'::after'),b=getComputedStyle(l,'::before');
      return {dot:r.top+parseFloat(d.top)+5,x:parseFloat(d.left)+5,end:b.display=='none'?null:r.bottom-parseFloat(b.bottom)}})""")
    assert len(tl) == 3 and len({t['x'] for t in tl}) == 1 and tl[2]['end'] is None, tl
    assert all(abs(tl[i]['end'] - tl[i + 1]['dot']) < 1 for i in (0, 1)) and tl[1]['dot'] - tl[0]['dot'] >= 34 * 2, tl
    rips = lambda: ev("[...document.querySelectorAll('#moments .torn i')].map(i=>i.style.clipPath)")
    r0 = rips(); assert all(r0); a.click('[data-energy="2"]'); a.wait(100); assert rips() == r0, 'Risse ändern sich'
    assert ev("[...document.querySelectorAll('textarea')].every(t=>!t.spellcheck)"), 'Rote Punkte unter Wörtern'
    fit = ev("[...document.querySelectorAll('#moments .line')].every(l=>{const r=document.createRange();r.selectNodeContents(l.querySelector('.bm'));return r.getBoundingClientRect().right-l.getBoundingClientRect().left<=parseFloat(getComputedStyle(l,'::after').left)})")
    assert fit, 'Punkt verdeckt die Uhrzeit'
    # Eigener Schreibstrich: immer da, frei neben der Schrift, folgt dem Text. Immer eine Zeile Vorrat im Feld.
    native = lambda: ev("getComputedStyle(document.activeElement).caretColor") != 'rgba(0, 0, 0, 0)'
    def pen():  # [x, Mitte] im Feld
        a.wait(30); assert a.pg.locator('.pen').count() == 1 and not native(), 'Strich fehlt oder doppelt'
        return ev("(()=>{const p=document.querySelector('.pen'),r=p.getBoundingClientRect(),o=p.parentNode.getBoundingClientRect();return [r.left-o.left,r.top-o.top]})()")
    a.click('#mtext'); p0 = pen(); assert abs(p0[1] - 17) < 3, p0
    a.pg.keyboard.type('auf'); p1 = pen()
    ink = ev("(()=>{const c=document.createElement('canvas').getContext('2d');c.font='25px Caveat';const m=c.measureText('auf');return [m.width,m.actualBoundingBoxRight]})()")
    assert ink[1] > ink[0] + 1 and p1[0] - p0[0] > ink[1] and p1[0] - p0[0] < ink[1] + 4, ('Strich schneidet in den Buchstaben', p0, p1, ink)
    a.pg.keyboard.type(' '); p2 = pen(); assert p2[0] > ink[0] + p0[0] + 3, p2
    a.pg.keyboard.press('ArrowLeft'); a.pg.keyboard.press('ArrowLeft'); assert p0[0] < pen()[0] < p1[0], 'Strich folgt nicht'
    a.pg.keyboard.press('End'); a.pg.keyboard.press('Shift+Enter'); p3 = pen(); assert abs(p3[0] - p0[0]) < 1 and abs(p3[1] - p0[1] - 34) < 2, (p0, p3)
    assert ev("document.activeElement.clientHeight") == 34 * 3
    a.pg.keyboard.press('Control+a'); a.wait(200); assert native() and not a.pg.locator('.pen').is_visible(), 'Markieren'
    a.fill('#mtext', 'viele Wörter ' * 9 + 'Ende'); w = ev("document.activeElement.clientWidth"); p4 = pen(); assert 0 < p4[0] < w and p4[1] > p0[1] + 60, p4
    ev("document.activeElement.value=''"); a.wait(250); assert abs(pen()[0] - p0[0]) < 1, 'Feld per Code geleert'
    a.click('#nt'); assert pen() and a.pg.locator('.book .pen').count() == 1
    ev("document.activeElement.blur()"); assert not a.pg.locator('.pen,.twin').count()
    a.fill('#mtext', ''); ev("document.activeElement.blur()")
    # Ohne Bewertung steht das Lineal da, setzt aber nichts. Schieben mit dem Finger setzt den Wert.
    assert a.text('#ml') == 'Schieben oder tippen' and left() == 5
    cdp = a.pg.context.new_cdp_session(a.pg)
    def swipe(dx):
        ev("document.querySelector('.rscroll').scrollIntoView({block:'center'})"); a.wait(100)
        y = ev("(r=>r.top+r.height/2)(document.querySelector('.rscroll').getBoundingClientRect())")
        t = lambda k, x: cdp.send('Input.dispatchTouchEvent', {'type': k, 'touchPoints': [] if k == 'touchEnd' else [{'x': x, 'y': y}]})
        t('touchStart', 195)
        for i in range(1, 11): t('touchMove', 195 + dx * i / 10); a.wait(16)
        a.wait(120); t('touchEnd', 0); a.wait(1300)
    swipe(-200); m = left()
    assert m > 5 and stored()['mood'] == m and a.pg.locator(f'.num.on[data-mood="{m}"]').count() == 1, (m, stored())
    assert stored()['note'] == long and ev("localStorage.getItem('mood10.entwuerfe')") is None, 'Entwurf nicht übernommen'
    a.click('[data-mood="9"]'); a.wait(900); assert stored()['mood'] == 9 == left() and a.text('#ml') == 'Großartig'
    a.click('[data-rsn="Gelacht"]'); swipe(60); assert stored()['reasons'] == ['Gelacht'], 'Gründe weg, obwohl der Tag gut bleibt'
    a.click('[data-energy="3"]'); a.wait(100); assert left() == stored()['mood'], 'Lineal springt beim Neuzeichnen'
    # Kopfzeile: oben durchsichtig, beim Scrollen deckend
    head = lambda: ev("getComputedStyle(document.querySelector('header')).backgroundColor")
    assert head() == 'rgb(241, 232, 217)', head()
    ev("scrollTo(0,0)"); a.wait(100); assert head() == 'rgba(0, 0, 0, 0)', head()
    # Entwurf und fremde Bewertung desselben Tages werden zusammengeführt
    a.click('[data-act="prev"]'); a.fill('#nt', 'Von hier'); a.click('[data-act="next"]')
    ev("""()=>{const k='mood10.v1',j=JSON.parse(localStorage.getItem(k)),d=Object.keys(JSON.parse(localStorage.getItem('mood10.entwuerfe')))[0];j.entries[d]={date:d,mood:4,reasons:[],props:[],who:{},energy:0,sleep:null,emotions:[],note:'Von dort',updated:1};localStorage.setItem(k,JSON.stringify(j))}""")
    a.pg.reload(); a.wait(500); a.click('[data-act="prev"]'); assert a.pg.input_value('#nt') == 'Von dort\n\nVon hier'
    # Abmelden löscht auch Entwürfe
    a.click('[data-act="prev"]'); a.fill('#nt', 'Geheim'); a.account('register', 'a@example.com', 'passwort123'); a.skip_pin()
    assert 'Geheim' in ev("localStorage.getItem('mood10.entwuerfe')")
    a.wait(2500); a.click('[data-act="klogout"]'); a.click('[data-act="klogout"]'); a.wait(1500)
    assert ev("localStorage.getItem('mood10.entwuerfe')") is None, 'Entwurf bleibt nach dem Abmelden liegen'
    a.skip_pin(); a.close_settings(); assert a.pg.input_value('#nt') == ''
    return a


def test_diary(b, url, gh):
    """Tagebucheintrag: füllt immer genau den Bildschirm, langer Text scrollt darin, auch beim Schreiben"""
    a = App(b, url, gh); a.skip_pin(); ev = a.pg.evaluate; kb = a.pg.keyboard
    st = lambda: ev("(m=>[m.clientHeight/34,m.className.split(' ').filter(c=>c!='grow').sort().join(' ')])(document.querySelector('#nt').parentElement)")
    gap = lambda: ev("document.querySelector('nav').getBoundingClientRect().top-document.querySelector('.book').getBoundingClientRect().bottom-scrollY")
    n = st()[0]; assert n == int(n) and n > 10 and 0 < gap() < 50, (st(), gap())                       # auch leer
    a.pg.set_viewport_size({'width': 390, 'height': 660}); a.wait(100); assert 5 < st()[0] < n and 0 < gap() < 50, (st(), gap())
    a.pg.set_viewport_size({'width': 700, 'height': 340}); a.wait(100); assert st()[0] == 5, st()       # quer: wenigstens fünf Zeilen
    a.pg.set_viewport_size({'width': 390, 'height': 844}); a.wait(100); assert st() == [n, ''], st()
    a.settings('pin'); a.click('[data-act="pinset"]'); a.pin('1234'); a.pin('1234'); a.pg.reload(); a.wait(400); a.pin('1234'); a.wait(200)
    assert st() == [n, ''] and 0 < gap() < 50, ('nach dem Entsperren', st(), gap())
    # Schreiben: Das Blatt bleibt gleich groß, die Seite steht still, die Zeile bleibt im Blatt zu sehen
    ev("scrollTo(0,0)"); a.click('#nt')
    inside = lambda: ev("(()=>{const p=document.querySelector('.pen').getBoundingClientRect().top,r=document.querySelector('#nt').parentElement.getBoundingClientRect();return p>r.top+10&&p<r.bottom-10&&scrollY===0})()")
    for i in range(1, 41): kb.type(f'Zeile {i}'); kb.press('Enter'); a.wait(40); assert inside() and st()[0] == n, (i, st())
    assert st()[1] == 'many up', st(); kb.press('Control+Home'); kb.type('x'); a.wait(80); assert inside() and 'down' in st()[1], st()
    ev("document.activeElement.blur()"); a.wait(100); assert st()[0] == n
    # Nach dem Neuladen steht das Ende da, scrollen geht, Antippen macht das Blatt nicht größer und lässt die Zeile stehen
    a.pg.reload(); a.wait(400); a.pin('1234'); a.wait(300); assert st() == [n, 'many up'], st()
    r = a.pg.locator('#nt').locator('..').bounding_box(); a.pg.mouse.move(r['x'] + 120, r['y'] + 200); a.pg.mouse.wheel(0, -300); a.wait(300); assert st() == [n, 'down many up'], st()
    a.pg.mouse.click(r['x'] + 120, r['y'] + 200); a.wait(100); c = ev("document.querySelector('.pen').getBoundingClientRect().top")
    assert st()[0] == n and abs(c - r['y'] - 200) < 34 and ev("scrollY") == 0, (st(), c, r)
    return a


def test_defaults(b, url, gh):
    """Neue Nutzer bekommen die neuen Standardlisten, angepasste Listen auf alten Geräten bleiben"""
    a = App(b, url, gh); a.skip_pin(); ev = a.pg.evaluate
    cats = ev("[...document.querySelectorAll('#app .cat')].map(e=>e.textContent)")
    assert cats == ['Schule und Arbeit', 'Leute', 'Sport und Körper', 'Freizeit', 'Wetter', 'Sonstiges'], cats
    props = ev("[...document.querySelectorAll('[data-prop]')].map(e=>e.dataset.prop)")
    assert len(props) == len(set(props)) and {'Entfall', 'Gereist'} <= set(props) and not {'Frei', 'Gezockt', 'Unterwegs', 'Function', 'Alkohol', 'Schach', 'Sudoku', 'Energydrink'} & set(props), props
    assert ev("(i=>[...document.querySelectorAll('[data-prop]')].filter(e=>i.includes(e.dataset.prop)&&e.hasAttribute('aria-haspopup')).length)(['Smalltalk','Gruppentreffen'])") == 2
    a.click('[data-prop="Smalltalk"]'); a.wait(300); assert 'Alleine' not in a.text('#who'); a.pg.keyboard.press('Escape')
    # Gerät mit eigenen Listen und altem Eintrag
    ev("""()=>{const d=new Date(Date.now()-864e5).toISOString().slice(0,10);localStorage.setItem('mood10.v1',JSON.stringify({entries:{[d]:{date:d,mood:7,reasons:[],props:['Function'],who:{Function:'Lena'},energy:0,sleep:null,emotions:['Verliebt'],note:'',updated:1}},
      settings:{v:3,whoV:1,props:[{name:'Meins',items:['Function','Bouldern']}],who:['Function'],bad:['A'],good:['B'],emotions:['Verliebt']},setTs:5}));localStorage.removeItem('mood10.entwuerfe')}""")
    a.pg.reload(); a.wait(500)
    assert ev("[...document.querySelectorAll('[data-prop],[data-emo]')].map(e=>e.dataset.prop||e.dataset.emo)") == ['Function', 'Bouldern', 'Verliebt']
    a.click('nav [data-tab="tagebuch"]'); a.click('#jlist .jb'); assert 'Function (Lena)' in a.text('#jlist')
    return a


def test_moments_max(b, url, gh):
    """Heute zeigt höchstens drei Momente, ältere durch Scrollen in der Zeitleiste"""
    a = App(b, url, gh); a.skip_pin(); ev = a.pg.evaluate
    def send(x): a.fill('#mtext', x); a.click('#mform .send'); a.wait(120)
    # Text der Momente, die ganz zu sehen sind
    seen = lambda: ev("(m=>{const r=m.getBoundingClientRect();return [...m.children].filter(l=>{const x=l.getBoundingClientRect();return x.top>=r.top-1&&x.bottom<=r.bottom+1}).map(l=>l.querySelector('.bt').textContent)})(document.querySelector('#moments'))")
    many = lambda: ev("document.querySelector('#moments').className.split(' ').filter(c=>c!='moments').sort().join(' ')")
    lang = 'Drei ist ein ziemlich langer Moment, der über mehrere Zeilen geht'
    for x in ('Eins', 'Zwei', lang): send(x)
    assert seen() == ['Eins', 'Zwei', lang] and many() == '', (seen(), many())
    send('Vier'); assert seen() == ['Zwei', lang, 'Vier'] and many() == 'many up', (seen(), many())
    send('Fünf'); assert seen() == [lang, 'Vier', 'Fünf'], seen()
    # Mit dem Finger/Mausrad nach oben, Löschen klappt dort und die Liste springt nicht weg
    ev("document.querySelector('#moments').scrollIntoView({block:'center'})"); a.pg.locator('#moments').hover(); a.pg.mouse.wheel(0, -900); a.wait(400)
    assert 'Eins' in seen() and many() == 'down many', (seen(), many())
    a.click('#moments .line'); a.wait(100); assert 'Eins' in seen(), 'Liste springt beim Antippen'
    a.click('[data-ndel]'); a.wait(100); assert 'Zwei' in seen(), seen()
    ev("document.querySelector('#moments').scrollTop=0"); send('Sechs'); assert seen()[-1] == 'Sechs', 'Neuer Moment nicht zu sehen'
    # Andere Breite, Seite zum Nachtragen zeigt weiter alle, nach dem Entsperren stimmt es noch
    a.pg.set_viewport_size({'width': 820, 'height': 1180}); a.wait(200); assert seen() == ['Vier', 'Fünf', 'Sechs'], seen()
    a.click('[data-act="moments"]'); assert a.pg.locator('.day .line[data-mom]').count() == 5 and len(seen()) == 5 and many() == '', seen()  # dort ist mehr Platz
    a.click('[data-mact="back"]')
    a.settings('pin'); a.click('[data-act="pinset"]'); a.pin('1234'); a.pin('1234'); a.pg.reload(); a.wait(400); a.pin('1234'); a.wait(300)
    assert seen() == ['Vier', 'Fünf', 'Sechs'], seen()
    return a


def test_energy(b, url, gh):
    """Energie-Balken: füllen sich bis zur Stufe, nochmal tippen löscht, gut zu treffen"""
    a = App(b, url, gh); a.skip_pin(); ev = a.pg.evaluate
    col = lambda: ev("[...document.querySelectorAll('.power button')].map(e=>getComputedStyle(e,'::before').backgroundColor)")
    on = lambda: a.pg.locator('.power .on').count()
    word = lambda: a.text('h2:has(+ .power) span')
    leer = col()[0]; assert on() == 0 and set(col()) == {leer} and word() == ''
    a.click('[data-mood="7"]'); a.click('[data-energy="3"]'); a.wait(100)
    c = col(); assert on() == 3 and word() == 'Normal' and len(set(c[:3])) == 3 and c[3:] == [leer] * 2 and leer not in c[:3], c
    assert a.pg.locator('.power [aria-pressed="true"]').get_attribute('data-energy') == '3'
    a.click('[data-energy="5"]'); a.wait(100); assert on() == 5 and len(set(col())) == 5 and word() == 'Voll'
    # Auch knapp über und unter dem Balken und zwischen zwei Balken trifft man
    hit = ev("""()=>{const b=document.querySelector('[data-energy="2"]');b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect(),at=(x,y)=>document.elementFromPoint(x,y)?.dataset.energy;
      return [r.height,at(r.left+r.width/2,r.top+3),at(r.left+r.width/2,r.bottom-3),at(r.left+1,r.top+22)]}""")
    assert hit == [44, '2', '2', '2'], hit
    a.click('[data-energy="2"]'); a.wait(700); a.pg.reload(); a.wait(400); assert on() == 2 and word() == 'Müde'
    gap = ev("(b=>parseFloat(getComputedStyle(b[0],'::before').width)/b[0].parentNode.clientWidth)(document.querySelectorAll('.power button'))"); assert gap > .175, 'Lücken zu breit'
    a.click('[data-energy="2"]'); a.wait(100); assert on() == 0 and word() == ''
    # Darüberziehen: füllt sich mit, gespeichert wird beim Loslassen, der Klick danach zählt nicht
    ev("document.querySelector('.power').scrollIntoView({block:'center'})")
    r = a.pg.locator('.power').bounding_box(); X = lambda i: r['x'] + r['width'] * (i - .5) / 5; y = r['y'] + 22
    saved = lambda: ev("Object.values(JSON.parse(localStorage.getItem('mood10.v1')).entries)[0].energy")
    a.pg.mouse.move(X(1), y); a.pg.mouse.down(); a.pg.mouse.move(X(4), y, steps=8); assert on() == 4 and word() == 'Fit'
    a.pg.mouse.move(X(3), y - 60, steps=4); assert on() == 3, 'Finger neben dem Balken'
    a.pg.mouse.move(X(5) + 200, y, steps=4); assert on() == 5; a.pg.mouse.move(X(2), y, steps=4); a.pg.mouse.up(); a.wait(700); assert on() == 2 and saved() == 2
    a.pg.mouse.move(X(2) - 15, y); a.pg.mouse.down(); a.pg.mouse.move(X(2) + 15, y, steps=4); a.pg.mouse.up(); a.wait(50); assert on() == 2, 'Ziehen auf derselben Stufe löscht'
    a.click('[data-energy="2"]'); assert on() == 0, 'Tippen nach dem Ziehen geht nicht'
    # Echte Berührung: quer wählt, hoch und runter scrollt nur die Seite
    cdp = a.pg.context.new_cdp_session(a.pg)
    def swipe(x1, y1, x2, y2):
        t = lambda k, x=0, y=0: cdp.send('Input.dispatchTouchEvent', {'type': k, 'touchPoints': [] if k == 'touchEnd' else [{'x': x, 'y': y}]})
        t('touchStart', x1, y1)
        for i in range(1, 11): t('touchMove', x1 + (x2 - x1) * i / 10, y1 + (y2 - y1) * i / 10); a.wait(16)
        t('touchEnd'); a.wait(300)
    top = ev("scrollY"); swipe(X(1), y, X(4), y + 12); assert on() == 4 and ev("scrollY") == top, (on(), ev("scrollY"), top)
    swipe(X(2), y, X(2) + 3, y + 150); assert on() == 4 and ev("scrollY") < top - 50, 'Scrollen über den Balken geht nicht'
    # Lange hin und her, dabei deutlich nach oben und unten rutschen: folgt bis zum Schluss, der Browser darf nicht scrollen
    ev("document.querySelector('.power').scrollIntoView({block:'center'})"); y = a.pg.locator('.power').bounding_box()['y'] + 22
    ev("window.tm=[];document.addEventListener('touchmove',e=>tm.push(e.defaultPrevented))")
    touch = lambda k, x=0, y=0: cdp.send('Input.dispatchTouchEvent', {'type': k, 'touchPoints': [] if k == 'touchEnd' else [{'x': x, 'y': y}]})
    top = ev("scrollY"); touch('touchStart', X(1), y)
    for n in range(6):
        for i in ((2, 3, 4, 5) if n % 2 == 0 else (4, 3, 2, 1)):
            touch('touchMove', X(i), y + (70 if i % 2 else -70)); a.wait(16); assert on() == i, (n, i, on())
    touch('touchMove', X(3), y + 40); touch('touchEnd'); a.wait(700)
    assert on() == 3 and saved() == 3 and ev("scrollY") == top and set(ev("tm")) == {True}, (on(), ev("tm"))
    ev("tm.length=0"); swipe(X(2), y, X(2) + 3, y + 150); assert True not in ev("tm") and on() == 3, 'Scrollen gesperrt'
    # Verwackeltes Tippen zählt genau einmal
    ev("document.querySelector('.power').scrollIntoView({block:'center'})"); y = a.pg.locator('.power').bounding_box()['y'] + 22
    touch('touchStart', X(4), y); touch('touchMove', X(4) + 3, y + 1); touch('touchEnd'); a.wait(400); assert on() == 4, on()
    # Bricht das System ab, bleibt die gezeigte Stufe und der nächste Versuch klappt
    touch('touchStart', X(1), y); touch('touchMove', X(2), y); cdp.send('Input.dispatchTouchEvent', {'type': 'touchCancel', 'touchPoints': []}); a.wait(100); assert on() == 2, on()
    swipe(X(1), y, X(5), y); assert on() == 5
    # Die Balken der Statistik heißen .bars und bleiben untereinander
    a.click('nav [data-tab="statistik"]'); a.click('[data-sfold="tage"]'); a.wait(200)
    assert set(ev("[...document.querySelectorAll('.bars')].map(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length)")) == {1}
    return a


def test_swipeback(b, url, gh):
    """Über den Tag: Liste füllt die Seite, Schreibblatt mit Uhrzeit, nach rechts wegwischen"""
    a = App(b, url, gh); a.skip_pin(); ev = a.pg.evaluate; a.click('[data-mood="7"]')
    # Leer: Blatt mit Uhrzeit. Ohne gestellte Uhrzeit gilt der Zeitpunkt des Abschickens, die Tastatur bleibt offen
    a.click('[data-act="moments"]'); assert a.pg.locator('.twbtn').is_visible() and not a.pg.locator('.mhint').is_visible()
    for x in ('Eins', 'Zwei', 'Drei', 'Vier', 'Fünf'): a.fill('#mdtext', x); a.click('#mdform .send'); a.wait(60)
    assert ev("Object.values(JSON.parse(localStorage.getItem('mood10.v1')).notes).every(n=>Date.now()-n.t<20000)") and ev("document.activeElement.id") == 'mdtext'
    seen = lambda: ev("(m=>{const r=m.getBoundingClientRect();return [...m.children].filter(l=>{const x=l.getBoundingClientRect();return x.top>=r.top-1&&x.bottom<=r.bottom+1}).map(l=>l.querySelector('.bt').textContent)})(document.querySelector('#moments'))")
    assert seen() == ['Eins', 'Zwei', 'Drei', 'Vier', 'Fünf'], seen()
    # Platz voll: nur die Liste scrollt, die Seite nicht, alles bleibt über der Leiste unten
    fits = lambda: ev("(()=>{const q=s=>document.querySelector(s).getBoundingClientRect();return document.documentElement.scrollHeight<=innerHeight&&q('.mhint').bottom<=q('nav').top&&q('.composer').bottom<=q('.mhint').top&&q('#moments').bottom<=q('.composer').top+1})()")
    assert fits()
    for i in range(6, 13): a.fill('#mdtext', f'Nr {i}'); a.click('#mdform .send'); a.wait(60)
    n = len(seen()); assert 5 <= n < 12 and seen()[-1] == 'Nr 12' and fits(), (seen(), fits())
    gap = ev("document.querySelector('nav').getBoundingClientRect().top-document.querySelector('.mhint').getBoundingClientRect().bottom"); assert 0 <= gap < 30, gap
    # Schreibblatt wächst: Liste gibt nach, das Neueste bleibt zu sehen
    a.fill('#mdtext', 'Ein langer Text. ' * 12); a.wait(150); assert len(seen()) < n and seen()[-1] == 'Nr 12' and fits(), seen()
    a.fill('#mdtext', ''); a.wait(150); assert len(seen()) == n and fits()
    a.click('.day .line:last-child'); a.wait(100); assert seen()[-1] == 'Nr 12', seen(); a.click('[data-mact="cancel"]'); a.wait(100); assert seen()[-1] == 'Nr 12'
    # Älteren ändern: Liste bleibt dort stehen
    ev("document.activeElement.blur();document.querySelector('#moments').scrollTop=0"); a.wait(100); a.click('.day .line:nth-child(1)'); a.wait(100)
    assert 'Eins' in seen() and a.pg.input_value('#mdtext') == 'Eins' and a.pg.locator('.day .arm').count() == 1, seen()
    a.fill('#mdtext', 'Eins neu'); a.click('#mdform .send'); a.wait(100); assert 'Eins neu' in seen(), seen()
    # Mit gestellter Uhrzeit einsortiert und gleich zu sehen
    ev("document.querySelector('#moments').scrollTop=9999"); a.time('00:00'); a.fill('#mdtext', 'Ganz früh'); a.click('#mdform .send'); a.wait(100); assert seen()[0] == 'Ganz früh', seen()
    cdp = a.pg.context.new_cdp_session(a.pg)
    t = lambda k, x=0, y=0: cdp.send('Input.dispatchTouchEvent', {'type': k, 'touchPoints': [] if k in ('touchEnd', 'touchCancel') else [{'x': x, 'y': y}]})
    def drag(x1, x2, dy=0, y=300, n=10, ms=16):
        t('touchStart', x1, y)
        for i in range(1, n + 1): t('touchMove', x1 + (x2 - x1) * i / n, y + dy * i / n); a.wait(ms)
    shift = lambda: ev("new DOMMatrix(getComputedStyle(document.querySelector('.sheet')).transform).m41")
    detail = lambda: a.pg.locator('#app .day').count() == 1 and not a.pg.locator('.sheet').count()
    # Ein Stück ziehen: Seite folgt, "Heute" liegt darunter; zurückgeschoben bleibt alles, wie es war
    a.fill('#mdtext', 'Angefangen'); ev("document.querySelector('#moments').scrollTop=0"); a.wait(100)
    top = a.pg.locator('.shead').bounding_box()['y']; drag(60, 200); assert abs(a.pg.locator('.sheet .shead').bounding_box()['y'] - top) < 1, 'Seite springt'
    assert 110 < shift() < 140 and a.pg.locator('#app .book').count() == 1, shift()
    t('touchMove', 90, 300); a.wait(120); t('touchEnd'); a.wait(500)
    assert detail() and a.pg.input_value('#mdtext') == 'Angefangen' and seen()[0] == 'Ganz früh'
    drag(60, 200); t('touchCancel'); a.wait(500); assert detail(), 'Abbruch durch das System'
    drag(200, 60); t('touchEnd'); a.wait(300); assert detail(), 'Nach links darf nichts tun'
    drag(100, 110, dy=-120); t('touchEnd'); a.wait(300); assert detail(), 'Scrollen darf nichts tun'
    a.click('.twbtn'); drag(150, 350, y=120); t('touchEnd'); a.wait(300); assert a.pg.locator('#app .day').count() == 1, 'Zeitrad offen'
    a.pg.keyboard.press('Escape')
    # Weit gezogen: zurück auf "Heute", angefangener Text kommt mit; danach geht alles normal weiter
    drag(60, 330); a.wait(100); t('touchEnd'); a.wait(500)
    assert not a.pg.locator('.sheet').count() and a.pg.locator('#app .book').count() == 1 and a.pg.input_value('#mtext') == 'Angefangen' and seen() == ['Nr 10', 'Nr 11', 'Nr 12'], seen()
    assert a.pg.locator('.rate .on').get_attribute('data-mood') == '7'
    drag(60, 330); t('touchEnd'); a.wait(300); assert not a.pg.locator('.sheet').count() and a.pg.locator('#app .book').count(), 'Wischen auf Heute'
    # Kurzer schneller Wisch reicht, auch auf einem Schnipsel begonnen
    a.click('[data-act="moments"]'); a.wait(100); y = a.pg.locator('.day .line').last.bounding_box()['y'] + 30
    drag(100, 190, y=y, n=5, ms=8); t('touchEnd'); a.wait(500); assert a.pg.locator('#app .book').count() == 1 and not a.pg.locator('.sheet').count()
    return a


def test_sort(b, url, gh):
    """Reihenfolge in den Einstellungen: nur nach langem Drücken, Kategorien und Eigenschaften"""
    a = App(b, url, gh); a.skip_pin(); ev = a.pg.evaluate; m = a.pg.mouse
    props = lambda: ev("(JSON.parse(localStorage.getItem('mood10.v1')||'{}').settings||{props:null}).props")
    cats = lambda: ev("[...document.querySelectorAll('.srows .srow span')].map(e=>e.textContent)")
    tags = lambda: ev("[...document.querySelectorAll('[data-sort] .tagx')].map(e=>e.firstChild.data)")
    mid = lambda sel, n: ev("([s,n])=>{const r=document.querySelectorAll(s)[n].getBoundingClientRect();return [r.left+r.width*.3,r.top+r.height/2]}", [sel, n])
    a.settings('eigenschaften'); c0 = cats(); assert c0[:3] == ['Schule und Arbeit', 'Leute', 'Sport und Körper'], c0
    # Kurz gezogen: nichts. Kurz getippt: öffnet wie immer
    p, q = mid('.srow', 2), mid('.srow', 0)
    m.move(*p); m.down(); m.move(*q, steps=5); a.wait(500); assert not a.pg.locator('.lift').count(); m.up(); a.wait(100); assert cats() == c0 or a.text('.shead h1') != 'Eigenschaften'
    if a.text('.shead h1') != 'Eigenschaften': a.click('[data-act="back"]')
    assert cats() == c0
    m.move(*p); m.down(); a.wait(230); assert not a.pg.locator('.lift').count(), 'Kategorie hebt zu früh ab'; m.move(p[0], p[1] + 30); m.up(); a.wait(100)
    if a.text('.shead h1') != 'Eigenschaften': a.click('[data-act="back"]')
    # Lange gedrückt und gleich losgelassen: weder verschoben noch geöffnet
    m.move(*p); m.down(); a.wait(500); assert a.pg.locator('.lift').count() == 1; m.up(); a.wait(300)
    assert a.text('.shead h1') == 'Eigenschaften' and cats() == c0 and not a.pg.locator('.lift').count()
    # Dritte Kategorie nach ganz oben, danach ans Ende
    m.move(*p); m.down(); a.wait(500); m.move(q[0], q[1] - 15, steps=8); m.up(); a.wait(300)
    want = [c0[2], c0[0], c0[1], *c0[3:]]; assert cats() == want and [x['name'] for x in props()] == want and a.text('.shead h1') == 'Eigenschaften', cats()
    m.move(*mid('.srow', 0)); m.down(); a.wait(500); e = mid('.srow', len(c0) - 1); m.move(e[0], e[1] + 15, steps=12); m.up(); a.wait(300)
    want = [c0[0], c0[1], *c0[3:], c0[2]]; assert cats() == want, cats()
    a.click(f'[data-page="p{len(c0) - 1}"]'); assert a.text('.shead h1') == 'Sport und Körper'
    # Eigenschaften mit dem Finger: die letzte (andere Zeile) nach vorn, die Seite scrollt nicht mit
    t0 = tags(); assert t0[0] == 'Gym' and mid('.tagx', 0)[1] != mid('.tagx', len(t0) - 1)[1]
    cdp = a.pg.context.new_cdp_session(a.pg)
    t = lambda k, x=0, y=0: cdp.send('Input.dispatchTouchEvent', {'type': k, 'touchPoints': [] if k in ('touchEnd', 'touchCancel') else [{'x': x, 'y': y}]})
    def drag(i, j, end='touchEnd', off=-8):
        x, y = mid('.tagx', i); X, Y = mid('.tagx', j); t('touchStart', x, y); a.wait(500)
        for k in range(1, 11): t('touchMove', x + (X + off - x) * k / 10, y + (Y - y) * k / 10); a.wait(16)
        t(end); a.wait(300)
    drag(len(t0) - 1, 0); assert tags() == [t0[-1], *t0[:-1]] and props()[-1]['items'] == tags() and ev("scrollY") == 0, tags()
    # Chips heben schon nach kurzem Drücken ab, sofortiges Wischen scrollt weiter; Kategorien brauchen länger (oben)
    now = tags(); x, y = mid('.tagx', 0); t('touchStart', x, y); a.wait(230); assert a.pg.locator('.lift').count() == 1; t('touchEnd'); a.wait(300); assert tags() == now
    t('touchStart', x, y); t('touchMove', x, y + 30); a.wait(300); assert not a.pg.locator('.lift').count(), 'Wischen hebt an'; t('touchEnd'); a.wait(100); assert tags() == now
    now = tags(); drag(0, 2, off=60); assert tags() == [now[1], now[2], now[0], *now[3:]], (now, tags())
    now = tags(); drag(0, 3, 'touchCancel'); assert tags() == now, 'Abbruch muss alles lassen'
    # Entfernen trifft danach das Richtige, "Heute" zeigt die neue Reihenfolge
    a.click('.tagx:nth-child(2) [data-rm]'); now.pop(1); assert tags() == now, tags()
    a.click('nav [data-tab="heute"]'); assert ev("[...document.querySelectorAll('#app .cat')].map(e=>e.textContent)") == want
    assert ev("[...document.querySelectorAll('[data-prop]')].map(e=>e.dataset.prop)")[-len(now):] == now
    a.pg.reload(); a.wait(400); a.settings('gefuehle'); f = tags(); drag(1, 0); assert tags() == [f[1], f[0], *f[2:]], tags()
    return a


def test_backup(b, url, gh):
    """Backup herunterladen und wieder einlesen"""
    a = App(b, url, gh); a.skip_pin()
    a.click('[data-mood="7"]'); a.click('[data-prop="Gym"]'); a.pg.keyboard.press('Escape'); a.wait(700)
    a.settings('daten')
    with a.pg.expect_download() as dl: a.click('[data-act="backup"]')
    path = dl.value.path()
    a.click('[data-act="wipe"]'); a.click('[data-act="wipe"]'); a.wait(200)
    assert a.entries() == []
    a.pg.set_input_files('#file', path); a.wait(500)
    assert len(a.entries()) == 1 and 'geladen' in a.text('#bst')
    return a


def test_unsent(b, url, gh):
    """Nicht abgeschickter Moment bleibt beim Neuzeichnen, beim Zurückwischen und über Mitternacht stehen"""
    a = App(b, url, gh); a.skip_pin(); ev = a.pg.evaluate
    a.click('[data-mood="7"]'); a.wait(600)  # ohne Bewertung bliebe die App über Mitternacht beim Entwurf von gestern
    a.fill('#mtext', 'Noch nicht fertig'); a.click('[data-act="sl+"]'); a.wait(100)
    assert a.pg.input_value('#mtext') == 'Noch nicht fertig', 'Text weg nach Tippen auf Schlaf'
    ev(HOOKS + ".then(h=>h.refresh())"); a.wait(100)
    assert a.pg.input_value('#mtext') == 'Noch nicht fertig', 'Text weg nach Synchronisierung'
    # Seite "Über den Tag" ist über Mitternacht offen: Text und Datum müssen zusammenpassen
    a.click('[data-act="moments"]'); assert a.pg.input_value('#mdtext') == 'Noch nicht fertig'
    a.background()
    ev("(()=>{const D=Date,plus=864e5;window.Date=class extends D{constructor(...x){x.length?super(...x):super(D.now()+plus)}static now(){return D.now()+plus}}})()")
    a.resume()
    head = a.text('#app h1') if a.pg.locator('#app .dnav').count() else a.text('.shead .mut')
    assert head == ev("new Date().toLocaleDateString('de-DE',{weekday:'long',day:'numeric',month:'long'})"), head
    box = '#mdtext' if a.pg.locator('#mdtext').count() else '#mtext'
    assert a.pg.input_value(box) == 'Noch nicht fertig'
    return a


# Hält die Antwort auf Abfragen fest, bis go() aufgerufen wird
SLOW_PULL = "(()=>{const f=window.fetch,w=new Promise(r=>{window.go=r});window.fetch=async(u,o)=>{const r=await f(u,o);if(String(u).includes(':runQuery'))await w;return r}})()"
# Dieselbe Modul-Instanz, die auch die App benutzt
HOOKS = "import(performance.getEntriesByType('resource').find(r=>r.name.includes('/hooks.js')).name).then(m=>m.hooks)"


def test_logout_during_sync(b, url, gh):
    """Abmelden während einer Synchronisierung: nichts kommt zurück, nichts geht verloren"""
    fb = FakeFirebase()
    a = App(b, url, gh, fb=fb); a.skip_pin(); a.click('[data-mood="7"]'); a.wait(700)
    a.account('register', 'aaron@example.com', 'passwort123'); a.skip_pin(); a.wait(500)
    if not a.pg.locator('.shead').count(): a.settings('konto')
    a.pg.evaluate(SLOW_PULL); a.click('[data-act="ksync"]'); a.wait(200)
    a.click('[data-act="klogout"]'); a.click('[data-act="klogout"]'); a.wait(300)
    a.pg.evaluate("go()"); a.wait(500)
    assert a.entries() == [], 'Einträge sind nach dem Abmelden wieder auf dem Gerät'
    assert a.pg.evaluate("localStorage.getItem('mood10.session')") is None
    # Ungespeichertes während einer laufenden Synchronisierung: wird vor dem Abmelden noch hochgeladen
    c = App(b, url, gh, fb=fb); c.account('login', 'aaron@example.com', 'passwort123'); c.skip_pin()
    c.pg.evaluate(SLOW_PULL); c.settings('konto'); c.click('[data-act="ksync"]'); c.wait(100)
    c.click('[data-act="back"]'); c.click('[data-page="gefuehle"]'); c.fill('[data-add] input', 'Neugierig'); c.click('[data-add] .btn')
    c.click('[data-act="back"]'); c.click('[data-page="konto"]'); c.click('[data-act="klogout"]'); c.click('[data-act="klogout"]'); c.wait(200)
    c.pg.evaluate("go()"); c.wait(1000)
    assert 'Nicht angemeldet' in c.text('.spage'), c.text('.spage')
    c.account('login', 'aaron@example.com', 'passwort123')
    assert 'Neugierig' in c.pg.evaluate("JSON.parse(localStorage.getItem('mood10.v1')).settings.emotions"), 'Änderung ging beim Abmelden verloren'
    return a, c


def test_sync_old_entry(b, url, gh):
    """Sehr alte Einträge ohne Zeitstempel werden einmal hochgeladen und gelten dann als erledigt"""
    fb = FakeFirebase()
    a = App(b, url, gh, fb=fb); a.skip_pin()
    a.pg.evaluate("localStorage.setItem('mood10.v1',JSON.stringify({entries:{'2026-01-05':{date:'2026-01-05',mood:6}}}))"); a.pg.reload(); a.wait(500)
    a.account('register', 'aaron@example.com', 'passwort123'); a.wait(500)
    assert len(sealed(fb)) == 2 and a.pg.evaluate("JSON.parse(localStorage.getItem('mood10.v1')).dirty") == {}
    return a


def test_sort_sync(b, url, gh):
    """Synchronisierung während des Verschiebens bricht das Ziehen nicht ab"""
    a = App(b, url, gh); a.skip_pin(); ev = a.pg.evaluate; m = a.pg.mouse; a.settings('eigenschaften')
    cats = lambda: ev("[...document.querySelectorAll('.srows .srow span')].map(e=>e.textContent)")
    box = lambda n: a.pg.locator('.srow').nth(n).bounding_box(); c = cats(); r, q = box(2), box(0)
    m.move(r['x'] + 40, r['y'] + 20); m.down(); a.wait(500); assert a.pg.locator('.lift').count() == 1
    ev(HOOKS + ".then(h=>h.refresh())"); a.wait(50); assert a.pg.locator('.lift').count() == 1, 'Ziehen abgebrochen'
    m.move(q['x'] + 40, q['y'] + 5, steps=8); m.up(); a.wait(300)
    assert cats() == [c[2], c[0], c[1], *c[3:]], cats()
    return a


DATA = "JSON.parse(localStorage.getItem('mood10.v1'))"


def plain_account(fb):
    """Konto aus der Zeit vor der Verschlüsselung"""
    fb.users['aaron@example.com'] = {'uid': 'u1', 'pw': 'passwort123'}
    day = lambda d, note, u: {'json': json.dumps({'date': d, 'mood': 7, 'reasons': [], 'props': [], 'who': {}, 'note': note, 'updated': u}), 'updated': u, 'deleted': False, 'srv': fb.now()}
    name = 'n-p-' + 'Lena'.lower().encode().hex()
    fb.docs['u1'] = {'2026-03-01': day('2026-03-01', 'Sehr geheim', 5), '2026-03-02': day('2026-03-02', 'Auch geheim', 6),
                     name: {'json': json.dumps({'name': 'Lena', 'updated': 5}), 'updated': 5, 'deleted': False, 'srv': fb.now()},
                     '2026-03-03': {'json': '', 'updated': 9, 'deleted': True, 'srv': fb.now()}}


def old_device(a, fb, entries, dirty):
    """Gerät, das vor der Verschlüsselung angemeldet war: hat eine Sitzung, aber keinen Schlüssel"""
    r = fb.login_result('u1', 'aaron@example.com')
    a.pg.evaluate("""([s,d])=>{localStorage.setItem('mood10.session',JSON.stringify(s));localStorage.setItem('mood10.v1',JSON.stringify(d));localStorage.setItem('mood10.pinAsked','1')}""",
                  [{'uid': 'u1', 'email': 'aaron@example.com', 'idToken': r['idToken'], 'refreshToken': r['refreshToken'], 'exp': 9e15},
                   {'entries': entries, 'owner': 'u1', 'dirty': dirty, 'srv': '2027-01-01T00:00:00Z'}])
    a.pg.reload(); a.wait(700)


def test_encrypt_move(b, url, gh):
    """Verschlüsselung: Klartext von früher wird ohne Nachfrage umgestellt, zwei alte Geräte, nichts geht verloren"""
    fb = FakeFirebase(); plain_account(fb)
    e = lambda d, n, u: {'date': d, 'mood': 3, 'reasons': [], 'props': [], 'who': {}, 'emotions': [], 'note': n, 'updated': u}
    a = App(b, url, gh, fb=fb)
    old_device(a, fb, {'2026-03-01': e('2026-03-01', 'Neuer Stand', 50), '2026-03-03': e('2026-03-03', 'weg', 4)}, {'2026-03-01': True}); a.wait(1500)
    assert not a.visible('#acct') and len(sealed(fb)) == 5, fb.docs   # 3 Tage (einer gelöscht), Person, Einstellungen
    online = re.sub(r'[A-Za-z0-9+/]{16,}=*', '#', json.dumps(fb.docs))   # ohne Geheimtext, dort steht "Gym" ab und zu durch Zufall
    for x in ('geheim', 'Neuer Stand', '2026-03', 'Lena', 'lena'.encode().hex(), 'mood', 'Gym'): assert x not in online, x
    d = a.pg.evaluate(DATA)
    assert d['entries']['2026-03-01']['note'] == 'Neuer Stand' and '2026-03-02' in d['entries'] and '2026-03-03' not in d['entries'] and d['dirty'] == {}, d
    # Zweites altes Gerät mit einer eigenen Änderung, und eine alte App-Version lädt noch Klartext hoch
    fb.docs['u1']['2026-03-04'] = {'json': json.dumps(e('2026-03-04', 'Nachzügler', 60)), 'updated': 60, 'deleted': False, 'srv': fb.now()}
    c = App(b, url, gh, fb=fb); old_device(c, fb, {'2026-03-05': e('2026-03-05', 'Nur hier', 70)}, {'2026-03-05': True}); c.wait(1500)
    a.resume()
    assert len(sealed(fb)) == 7 and a.entries() == c.entries() and {'2026-03-04', '2026-03-05'} <= set(a.entries()), (a.entries(), c.entries())
    return a, c


def test_encrypt_interrupted(b, url, gh):
    """Umstellung bricht vor dem Löschen des Klartexts ab: Der nächste Durchgang holt es nach"""
    fb = FakeFirebase(); plain_account(fb); a = App(b, url, gh, fb=fb)
    a.pg.evaluate("""(()=>{const f=window.fetch;window.fetch=(u,o)=>window.kaputt!==0&&String(o?.body).includes('"delete"')?Promise.reject(new Error('x')):f(u,o)})()""")
    a.account('login', 'aaron@example.com', 'passwort123'); a.skip_pin()
    assert '2026-03-01' in fb.docs['u1'] and 'schluessel' in fb.docs['u1']
    a.pg.evaluate("window.kaputt=0"); a.resume()
    assert len(sealed(fb)) == 5 and len(a.entries()) == 2, fb.docs
    return a


def old_box(app, fb, pw):
    """Verpackt den Schlüssel wie die Version davor (v: 1) mit dem Passwort"""
    box = json.loads(fb.docs['u1']['schluessel']['json'])
    fb.docs['u1']['schluessel'] = {'json': app.pg.evaluate("""async([b,pw])=>{
      const e=new TextEncoder(),u=t=>Uint8Array.from(atob(t),c=>c.charCodeAt(0)),t=x=>btoa(String.fromCharCode(...new Uint8Array(x))),r=n=>crypto.getRandomValues(new Uint8Array(n));
      const s=r(16),iv=r(12),base=await crypto.subtle.importKey('raw',e.encode(pw),'PBKDF2',false,['deriveKey']);
      const k=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:s,iterations:600000},base,{name:'AES-GCM',length:256},false,['encrypt']);
      const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:e.encode(b.kid)},k,u(b.raw));
      return JSON.stringify({v:1,kid:b.kid,pw:[{s:t(s),n:600000,iv:t(iv),ct:t(ct)}]})}""", [box, pw]), 'updated': 0, 'deleted': False, 'srv': fb.now()}


def test_encrypt_password(b, url, gh):
    """Passwort vergessen: Nach dem Zurücksetzen ist alles wieder da. Alte Schlüssel mit Passwort werden umgestellt"""
    fb = FakeFirebase(); user = lambda pw: fb.users['aaron@example.com'].update(pw=pw)
    box = lambda: json.loads(fb.docs['u1']['schluessel']['json'])
    a = App(b, url, gh, fb=fb); a.skip_pin(); a.click('[data-mood="8"]'); a.wait(700)
    a.account('register', 'aaron@example.com', 'passwort123'); a.wait(500); days = a.entries(); assert days and len(sealed(fb)) == 2
    a.settings('konto') if not a.pg.locator('[data-act="klogout"]').count() else None
    a.click('[data-act="klogout"]'); a.click('[data-act="klogout"]'); a.wait(1000)
    assert a.entries() == [] and a.pg.evaluate("localStorage.getItem('mood10.key')") is None
    # Zurückgesetzt und nirgends mehr angemeldet
    user('per-mail-1'); c = App(b, url, gh, fb=fb); c.account('login', 'aaron@example.com', 'per-mail-1'); c.skip_pin()
    assert not c.visible('#acct') and c.entries() == days
    # Alter Schlüssel: Gerät, das ihn kennt, stellt ihn ohne Nachfrage um
    old_box(c, fb, 'per-mail-1'); c.pg.evaluate("(()=>{const k=JSON.parse(localStorage.getItem('mood10.key'));delete k.v;localStorage.setItem('mood10.key',JSON.stringify(k))})()")
    kid = box()['kid']; c.pg.reload(); c.wait(1500); assert box()['v'] == 2 and box()['kid'] == kid and not c.visible('#acct')
    # Alter Schlüssel auf einem neuen Gerät: das Passwort genügt
    old_box(c, fb, 'per-mail-1'); d = App(b, url, gh, fb=fb); d.account('login', 'aaron@example.com', 'per-mail-1'); d.skip_pin()
    assert box()['v'] == 2 and d.entries() == days
    # Alter Schlüssel und zurückgesetztes Passwort: einmal das alte
    old_box(c, fb, 'per-mail-1'); user('per-mail-2'); f = App(b, url, gh, fb=fb); f.account('login', 'aaron@example.com', 'per-mail-2')
    assert 'Altes Passwort' in f.text('#acct') and f.pg.evaluate("localStorage.getItem('mood10.session')") is None
    f.fill('#aold', 'falsch'); f.click('#aform .btn'); f.wait(1200); assert f.text('#amsg') == 'Das alte Passwort stimmt nicht.'
    f.fill('#aold', 'per-mail-1'); f.click('#aform .btn'); f.wait(1500); assert box()['v'] == 2 and f.entries() == days
    # Neu anfangen: Ein anderes Gerät hat die Einträge noch und bringt sie von selbst zurück
    old_box(c, fb, 'per-mail-1'); g = App(b, url, gh, fb=fb); g.account('login', 'aaron@example.com', 'per-mail-2')
    g.click('[data-act="acover"]'); assert len(sealed(fb)) == 2
    g.click('[data-act="acover"]'); g.wait(1500); assert g.entries() == [] and box()['kid'] != kid; g.skip_pin()
    c.resume(); g.resume(); assert g.entries() == c.entries() == days
    return a, c, d, f, g


def test_streaks(b, url, gh):
    """Streaks: auswählen, zählen, abhaken, Monatsfenster, nachtragen, verschieben, Tagebuch-Flamme"""
    a = App(b, url, gh); a.skip_pin(); ev = a.pg.evaluate; m = a.pg.mouse
    ev("""()=>{const d={entries:{},deleted:{}};const t=new Date();
      for(let i=1;i<=80;i++){const x=new Date(t.getFullYear(),t.getMonth(),t.getDate()-i);const k=x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');
      d.entries[k]={date:k,mood:6,reasons:[],props:['Gelernt',...(i<=3||i===5?['Gym']:[]),...(i===2?['Schnee']:[])],who:i===5?{Gym:'Lena'}:{},emotions:[],note:i<=2?'Text':'',updated:1}}
      localStorage.setItem('mood10.v1',JSON.stringify(d))}""")
    a.pg.reload(); a.wait(500); a.skip_pin()
    says = lambda: ev("[...document.querySelectorAll('.ci')].map(e=>e.getAttribute('aria-label'))")
    day = lambda n: ev("n=>{const x=new Date();x.setDate(x.getDate()-n);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')}", n)
    entry = lambda n: ev("k=>JSON.parse(localStorage.getItem('mood10.v1')).entries[k]", day(n))
    for tab in ('kalender', 'tagebuch', 'heute'):
        a.click(f'nav [data-tab="{tab}"]'); assert a.text('#dstreak') == '2', tab
    a.settings(); assert not a.pg.locator('#dstreak').is_visible(); a.close_settings()
    a.click('nav [data-tab="statistik"]')
    assert ev("document.querySelector('#app').firstElementChild.className") == 'streaks', 'Streaks stehen nicht ganz oben'
    assert a.text('#dstreak') == '2' and not a.pg.locator('#dstreak.on').count()
    a.click('.snone [data-act="streaks"]')
    for p in ('Gym', 'Gelernt', 'Schnee'): a.click(f'[data-streak="{p}"]')
    a.click('.sh [data-act="streaks"]')
    offen = ['Gym: 3 Tage, heute noch offen', 'Gelernt: 80 Tage, heute noch offen', 'Schnee: 0 Tage, noch nicht begonnen']
    assert says() == offen, says()
    # Antippen: heute eintragen (noch ohne Bewertung) und zurücknehmen
    a.click('[data-tick="Gym"]'); assert says()[0] == 'Gym: 4 Tage, heute geschafft', says()
    a.click('nav [data-tab="heute"]'); assert a.pg.locator('[data-prop="Gym"].on').count() == 1, 'Heute zeigt das Abgehakte nicht'
    a.fill('#nt', 'Hallo'); assert a.text('#dstreak') == '3', 'Flamme zählt beim Schreiben nicht mit'
    a.click('[data-mood="7"]'); a.wait(700); a.click('nav [data-tab="statistik"]')
    assert a.text('#dstreak') == '3' and a.pg.locator('#dstreak.on').count() and entry(0)['props'] == ['Gym'] and entry(0)['mood'] == 7
    a.click('[data-tick="Gym"]'); assert says() == offen and entry(0)['props'] == [] and entry(0)['note'] == 'Hallo'
    # Halten öffnet das Monatsfenster, Loslassen ändert nichts
    def mid(sel): r = a.pg.locator(sel).first.bounding_box(); return r['x'] + r['width'] / 2, r['y'] + min(30, r['height'] / 2)
    def hold(sel, ms): m.move(*mid(sel)); m.down(); a.wait(ms); m.up(); a.wait(100)
    hold('[data-tick="Gym"]', 650)
    assert a.pg.locator('.mcard').is_visible() and says() == offen, 'Halten hakt ab'
    assert 'Längster Streak: 3 Tage' in a.text('.mcard') and a.pg.locator('.mpane').count() >= 3
    assert ev("(()=>{const p=document.querySelector('.mpages');return p.scrollLeft>p.clientWidth})()"), 'aktueller Monat steht nicht da'
    # Nachtragen: kurz tippen nichts, halten füllt den Tag. Auch in einem Monat davor
    def show(k): ev("k=>{const p=document.querySelector('.mpages'),c=document.querySelector(`[data-mday=\"${k}\"]`).closest('.mpane');p.scrollLeft=c.offsetLeft-p.offsetLeft}", k); a.wait(250)
    k4 = f'[data-mday="{day(4)}"]'; show(day(4))
    a.click(k4); assert 'Gym' not in entry(4)['props']
    m.move(*mid(k4)); m.down(); a.wait(300); assert a.pg.locator(k4 + '.fill').count() and 'Gym' not in entry(4)['props'], 'keine Rückmeldung beim Halten'
    m.up(); a.wait(600); assert 'Gym' not in entry(4)['props'], 'zu früh losgelassen'
    hold(k4, 850); assert 'Gym' in entry(4)['props'] and a.pg.locator(k4 + '.on').count() and 'Längster Streak: 5 Tage' in a.text('.mcard')
    k5 = f'[data-mday="{day(5)}"]'; show(day(5))
    hold(k5, 850); assert 'Gym' not in entry(5)['props'] and 'Gym' not in entry(5)['who']
    hold(k5, 850); assert entry(5)['who'].get('Gym') == 'Lena', 'Name nach Vertippen weg'
    m.click(5, 5); a.wait(100); assert not a.pg.locator('#smon').count() and says()[0] == 'Gym: 5 Tage, heute noch offen', says()
    a.pg.focus('[data-tick="Schnee"]'); a.pg.keyboard.press('ArrowDown'); assert a.pg.locator('.mcard').is_visible(); a.pg.keyboard.press('Escape'); assert not a.pg.locator('#smon').count()
    # Halten und ziehen: letzten Kreis nach vorn, ohne Fenster und ohne Abhaken
    x, y = mid('[data-tick="Schnee"]'); X, Y = mid('[data-tick="Gym"]')
    m.move(x, y); m.down(); a.wait(320); m.move(X - 15, Y, steps=10); a.wait(400); assert not a.pg.locator('#smon').count(); m.up(); a.wait(300)
    assert [s.split(':')[0] for s in says()] == ['Schnee', 'Gym', 'Gelernt'] and '0 Tage' in says()[0], says()
    # Über den Rand gezogen: Der Kreis bleibt im Bild, sonst verkleinert das iPhone die Seite
    x, y = mid('[data-tick="Gelernt"]')
    for X in (389, 1):
        m.move(x, y); m.down(); a.wait(320); m.move(X, y + 60, steps=8); r = ev("(()=>{const r=document.querySelector('.lift').getBoundingClientRect();return [r.left,r.right,document.documentElement.scrollWidth]})()")
        assert r[0] >= 0 and r[1] <= 390 and r[2] <= 390, r
        m.move(x + 12, y, steps=8); m.up(); a.wait(300)
    a.pg.reload(); a.wait(500); a.click('nav [data-tab="statistik"]'); assert [s.split(':')[0] for s in says()] == ['Schnee', 'Gym', 'Gelernt']
    return a


def two_devices(b, url, gh):
    """Zwei Geräte im selben Konto, beide auf der Ansicht Heute"""
    fb = FakeFirebase(); out = []
    for mode in ('register', 'login'):
        a = App(b, url, gh, fb=fb); a.skip_pin(); a.account(mode, 'aaron@example.com', 'passwort123'); a.skip_pin(); a.close_settings(); a.wait(700); out.append(a)
    return fb, *out


def pull(a, ms=900):  # wie das regelmäßige Nachsehen, ohne darauf zu warten
    a.pg.evaluate("import(performance.getEntriesByType('resource').find(r=>/\\/js\\/account\\.js/.test(r.name)).name).then(m=>m.syncNow())"); a.wait(ms)


def offline(a, on):
    if on: a.ctx.route('https://firestore.googleapis.com/**', OFF)
    else: a.ctx.unroute('https://firestore.googleapis.com/**', OFF)


OFF = lambda route: route.abort()
ENTRY = "Object.values(JSON.parse(localStorage.getItem('mood10.v1')).entries)[0]"


def test_sync_draft(b, url, gh):
    """Tage ohne Bewertung und Streaks sind auf allen Geräten gleich, auch wenn beide offline weiterschreiben"""
    fb, a, c = two_devices(b, url, gh)
    a.click('nav [data-tab="statistik"]'); a.click('.snone [data-act="streaks"]'); a.click('[data-streak="Gelernt"]'); a.click('.sh [data-act="streaks"]')
    a.click('[data-tick="Gelernt"]'); a.click('nav [data-tab="heute"]'); a.fill('#nt', 'Hallo'); pull(a); pull(c)
    assert c.pg.input_value('#nt') == 'Hallo' and c.text('#dstreak') == '1' == a.text('#dstreak'), 'Entwurf kommt nicht an'
    c.click('nav [data-tab="statistik"]'); assert c.pg.get_attribute('.ci', 'aria-label') == 'Gelernt: 1 Tag, heute geschafft' and c.entries() == []
    # A schreibt offline weiter, C nimmt eine Eigenschaft zurück und bewertet den Tag
    offline(a, True); a.fill('#nt', 'Hallo Welt'); a.click('[data-prop="Prüfung"]'); a.pg.evaluate('document.activeElement.blur()'); a.wait(200)
    c.click('nav [data-tab="heute"]'); c.click('[data-prop="Gelernt"]'); c.click('[data-mood="7"]'); c.wait(600); pull(c)
    offline(a, False); pull(a, 1200); pull(c)
    for x in (a, c):
        e = x.pg.evaluate(ENTRY); assert (e['mood'], e['note'], e['props']) == (7, 'Hallo Welt', ['Prüfung']), e
        assert x.pg.input_value('#nt') == 'Hallo Welt' and x.pg.evaluate("localStorage.getItem('mood10.entwuerfe')") is None
        assert x.pg.evaluate(DATA + '.dirty') == {} == x.pg.evaluate(DATA + '.base') == x.pg.evaluate(DATA + '.sent')
    # Entwurf von früher ohne Zeitstempel wird nachträglich hochgeladen; geleert verschwindet er überall
    a.pg.evaluate("localStorage.setItem('mood10.entwuerfe',JSON.stringify({'2026-01-03':{date:'2026-01-03',mood:0,reasons:[],props:['Gelernt'],who:{},energy:0,sleep:null,emotions:[],highlight:'',note:''}}))")
    a.pg.reload(); a.wait(1200); a.skip_pin(); pull(c)
    assert 'Gelernt' in c.pg.evaluate("localStorage.getItem('mood10.entwuerfe')")
    # Eine alte App-Version hat einen Entwurf bei den Personen abgelegt
    c.pg.evaluate("()=>{const j=JSON.parse(localStorage['mood10.v1']),d=JSON.parse(localStorage['mood10.entwuerfe'])['2026-01-03'];delete d.date;j.people['n-p-d-2026-01-03']={...d,name:'Alleine'};localStorage['mood10.v1']=JSON.stringify(j);localStorage.removeItem('mood10.entwuerfe')}")
    c.pg.reload(); c.wait(800); c.skip_pin()
    c.click('[data-mood="6"]'); c.wait(600)  # speichert den umgestellten Stand
    assert c.pg.evaluate(DATA + '.people') == {} and 'Gelernt' in c.pg.evaluate("localStorage.getItem('mood10.entwuerfe')")
    return a, c


def test_sync_merge(b, url, gh):
    """Zwei Geräte ändern denselben Tag oder die Einstellungen: nichts wird überschrieben"""
    fb, a, c = two_devices(b, url, gh)
    a.click('[data-mood="7"]'); a.fill('#nt', 'Morgens'); a.wait(600); pull(a); pull(c)
    # C tippt gerade, während die Änderung von A ankommt
    c.pg.focus('#nt'); c.pg.keyboard.press('End')
    a.click('[data-prop="Gelernt"]'); a.wait(600); pull(a); pull(c); c.pg.keyboard.type(' und mehr'); c.wait(600); pull(c); pull(a)
    for x in (a, c): e = x.pg.evaluate(ENTRY); assert (e['props'], e['note']) == (['Gelernt'], 'Morgens und mehr'), e
    c.pg.evaluate('document.activeElement.blur()'); c.wait(900); assert c.pg.locator('[data-prop="Gelernt"].on').count() == 1, 'Anzeige veraltet'
    # Beide offline: Texte und Listen vereinen
    for x in (a, c): offline(x, True)
    for x, t, p in ((a, ' A', 'Schule'), (c, ' C', 'Regen')):
        x.fill('#nt', 'Morgens und mehr' + t); x.click(f'[data-prop="{p}"]'); x.pg.evaluate('document.activeElement.blur()'); x.wait(600)
        x.settings('gefuehle'); x.fill('[data-add] input', 'Neu' + t[1]); x.click('[data-add] .btn'); x.close_settings()
    for x in (a, c): offline(x, False)
    pull(a); pull(c); pull(a)
    es = [x.pg.evaluate(ENTRY) for x in (a, c)]; assert es[0] == es[1], es
    assert es[0]['note'] in ('Morgens und mehr A C', 'Morgens und mehr C A') and set(es[0]['props']) == {'Gelernt', 'Schule', 'Regen'}, es[0]
    for x in (a, c): assert {'NeuA', 'NeuC'} <= set(x.pg.evaluate(DATA + '.settings.emotions')), 'Einstellungen überschrieben'
    # Die Uhr von A geht vor: Spätere Änderungen von C müssen trotzdem ankommen
    a.pg.evaluate("(()=>{const n=Date.now;Date.now=()=>n()+36e5})()"); a.click('[data-energy="2"]'); a.wait(600); pull(a); pull(c)
    c.click('[data-energy="5"]'); c.wait(600); pull(c); pull(a); assert a.pg.evaluate(ENTRY)['energy'] == 5, 'Falsche Uhr verschluckt Änderungen'
    # Hochgeladen, aber die Antwort kam nie an (App angehalten): Gelöschter Text kommt nicht zurück
    lost = lambda route: (fb.handle(FakeRoute, route.request), route.abort()) if route.request.url.endswith(':commit') else fb.handle(route, route.request)
    a.fill('#nt', 'Zu viel Text'); a.wait(600); a.ctx.route('https://firestore.googleapis.com/**', lost); pull(a)
    a.ctx.unroute('https://firestore.googleapis.com/**', lost); a.fill('#nt', 'Zu'); a.wait(600); pull(a); pull(c)
    assert a.pg.evaluate(ENTRY)['note'] == c.pg.evaluate(ENTRY)['note'] == 'Zu', a.pg.evaluate(ENTRY)
    # Auf C gelöscht, während A gerade schreibt: Das Neue bleibt als Entwurf
    c.pg.evaluate('document.activeElement.blur()'); c.click('[data-act="del"]'); c.click('[data-act="del"]'); pull(c)
    a.pg.focus('#nt'); pull(a); a.pg.keyboard.press('End'); a.pg.keyboard.type(' spät'); a.wait(700)
    assert a.entries() == [] and 'spät' in a.pg.evaluate("localStorage.getItem('mood10.entwuerfe')")
    return a, c


class FakeRoute:
    fulfill = staticmethod(lambda **k: None)


def test_sync_when(b, url, gh):
    """Hochladen beim Verlassen und nach einer Funkpause, Neues holen, solange die App offen ist, angefangener Moment übersteht Neustart"""
    fb, a, c = two_devices(b, url, gh); n = len(sealed(fb))
    a.click('[data-mood="7"]'); a.background(); a.wait(500); assert len(sealed(fb)) == n + 1, 'Beim Verlassen nicht hochgeladen'
    a.resume(); offline(a, True); a.click('[data-energy="3"]'); a.wait(3000); assert a.pg.evaluate(DATA + '.dirty') != {}
    offline(a, False); a.pg.evaluate("dispatchEvent(new Event('online'))"); a.wait(1000); assert a.pg.evaluate(DATA + '.dirty') == {}, 'Nach der Funkpause nicht hochgeladen'
    c.wait(31000); assert c.entries() == a.entries() and c.pg.evaluate(ENTRY)['energy'] == 3, 'Offene App holt nichts Neues'
    a.pg.locator('#mtext').press_sequentially('Halb'); a.pg.reload(); a.wait(700); assert a.pg.input_value('#mtext') == 'Halb', 'Angefangener Moment weg'
    a.click('#mform .send'); a.pg.reload(); a.wait(700); assert a.pg.input_value('#mtext') == ''
    a.fill('#mtext', 'Privat'); a.settings('konto'); a.click('[data-act="klogout"]'); a.click('[data-act="klogout"]'); a.wait(1200); a.close_settings()
    assert a.pg.input_value('#mtext') == '', 'Angefangener Moment bleibt nach dem Abmelden'
    return a, c


TESTS = {'syncdraft': test_sync_draft, 'syncmerge': test_sync_merge, 'syncwhen': test_sync_when, 'streaks': test_streaks, 'entry': test_entry, 'people': test_people, 'press': test_people_press, 'settings': test_settings, 'kept': test_people_kept, 'views': test_views, 'stats': test_stats, 'pin': test_pin, 'lockbar': test_lock_bar, 'pinforgot': test_pin_forgot_clears_sync,
         'account': test_account, 'separate': test_accounts_separate, 'reset': test_reset_and_password,
         'legacy': test_legacy_move, 'moments': test_moments, 'detail': test_moments_detail, 'feel': test_feel, 'feelonly': test_feel_only, 'backup': test_backup, 'notebook': test_notebook, 'diary': test_diary, 'defaults': test_defaults, 'max': test_moments_max, 'energy': test_energy, 'swipeback': test_swipeback, 'sort': test_sort,
         'unsent': test_unsent, 'logoutsync': test_logout_during_sync, 'oldentry': test_sync_old_entry, 'sortsync': test_sort_sync,
         'encrypt': test_encrypt_move, 'interrupted': test_encrypt_interrupted, 'encpw': test_encrypt_password}

if __name__ == '__main__':
    url = start_server()
    chosen = sys.argv[1:] or list(TESTS)
    failed = 0
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME) if CHROME else p.chromium.launch()
        for name in chosen:
            gh = FakeGitHub()
            try:
                res = TESTS[name](browser, url, gh)
                apps = res if isinstance(res, tuple) else (res,)
                errs = [e for x in apps if isinstance(x, App) for e in x.errors]
                assert not errs, errs
                print(f'ok    {name}: {TESTS[name].__doc__}')
            except Exception as e:
                failed += 1
                print(f'FEHLER {name}: {e}')
                traceback.print_exc(limit=2)
        browser.close()
    print('Alle Tests bestanden.' if not failed else f'{failed} Test(s) fehlgeschlagen.')
    sys.exit(1 if failed else 0)
