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


# ---------- Hilfen ----------
class App:
    """Ein Gerät = eigener Browser-Kontext mit eigenem Speicher."""
    def __init__(self, browser, url, gh, color='light'):
        self.ctx = browser.new_context(viewport={'width': 390, 'height': 844}, color_scheme=color)
        self.ctx.route('https://api.github.com/**', gh.handle)
        self.pg = self.ctx.new_page()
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
        if self.visible('#lock'): self.click('[data-act="lskip"]')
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
    assert a.pg.evaluate("document.activeElement.dataset.who") == 'Telefoniert', 'Namensfeld bekommt keinen Fokus'
    order = a.pg.evaluate("[...document.querySelector('.whobox').parentElement.children].map(e=>e.dataset.prop||'BOX')")
    assert order[order.index('Telefoniert') + 1] == 'BOX', 'Namensfeld steht nicht direkt unter der Option'
    a.pg.keyboard.type('Lena, Max'); a.wait(800)
    a.pg.reload(); a.wait(500)
    e = a.pg.evaluate("Object.values(JSON.parse(localStorage.getItem('mood10.v1')).entries)[0]")
    assert e['mood'] == 3 and e['reasons'] == ['Stress'] and e['who']['Telefoniert'] == 'Lena, Max', e
    a.click('[data-mood="9"]'); a.wait(700)
    e = a.pg.evaluate("Object.values(JSON.parse(localStorage.getItem('mood10.v1')).entries)[0]")
    assert e['reasons'] == [], 'Gründe bleiben beim Wechsel von schlecht zu gut stehen'
    return a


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
        a.fill('#q', 'Lena'); a.wait(200)
        assert a.pg.evaluate("document.querySelectorAll('#jlist .ent').length") == 30
        a.click('nav [data-tab="statistik"]'); a.wait(300)
        assert 'Mit wem du Zeit verbringst' in a.text('#app')
        assert a.pg.evaluate("document.querySelectorAll('#chart circle').length") == 30
        assert not a.errors, a.errors
    return a


def test_pin(b, url, gh):
    """PIN festlegen, entsperren, falsche PIN, Sperre beim Verlassen, ausschalten"""
    a = App(b, url, gh)
    assert a.text('#lt') == 'Neue PIN festlegen'
    a.pin('1234'); assert a.text('#lt') == 'PIN wiederholen'
    a.pin('1234'); assert not a.visible('#lock')
    a.click('[data-mood="6"]'); a.wait(700)
    a.pg.reload(); a.wait(500)
    assert a.visible('#lock') and a.text('#lt') == 'PIN eingeben'
    a.pin('9999'); assert a.text('#lm') == 'Falsche PIN'
    a.pin('1234'); assert not a.visible('#lock')
    a.background(); assert a.visible('#lock'), 'Keine Sperre beim Verlassen'
    a.resume(); a.pin('1234')
    a.click('[data-act="settings"]'); a.click('[data-act="pinoff"]'); a.pin('1234')
    assert a.pg.evaluate("localStorage.getItem('mood10.pin')") is None
    assert a.entries(), 'Eintrag verloren'
    return a


def test_pin_forgot_clears_sync(b, url, gh):
    """'PIN vergessen' löscht auch die Verbindung zum Online-Speicher"""
    a = App(b, url, gh)
    a.pg.evaluate("localStorage.setItem('mood10.sync',JSON.stringify({repo:'x',token:'t',key:'k'}));localStorage.setItem('mood10.pin',JSON.stringify({salt:'s',hash:'h'}))")
    a.pg.reload(); a.wait(400)
    a.click('[data-act="lforgot"]'); a.click('[data-act="lwipe"]'); a.click('[data-act="lwipe"]'); a.wait(600)
    assert a.pg.evaluate("localStorage.getItem('mood10.sync')") is None
    return a


def test_sync(b, url, gh):
    """Online-Speicher: einrichten, zweites Gerät, Änderungen und Löschungen in beide Richtungen"""
    a = App(b, url, gh); a.skip_pin()
    a.click('[data-mood="8"]'); a.wait(700)
    a.click('[data-act="settings"]'); a.click('[data-act="sysetup"]')
    a.fill('#sytok', TOKEN); a.fill('#sypw', 'passwort123'); a.fill('#sypw2', 'passwort123'); a.click('#syform .btn'); a.wait(3500)
    code = a.text('#rcode')
    assert re.fullmatch(r'[A-Z2-9]{4}(-[A-Z2-9]{4}){4}', code), code
    assert TOKEN not in gh.text('vault.json') and '"mood"' not in gh.text('data.json'), 'Daten nicht verschlüsselt'
    a.click('[data-act="sycodedone"]')
    c = App(b, url, gh)
    assert c.visible('#join')
    c.fill('#jpw', 'falsch'); c.click('#jform .btn'); c.wait(1500); assert c.text('#jmsg') == 'Falsches Passwort.'
    c.fill('#jpw', 'passwort123'); c.click('#jform .btn'); c.wait(3500)
    assert c.entries() == a.entries()
    c.skip_pin(); c.click('[data-act="prev"]'); c.click('[data-mood="2"]'); c.wait(4000)
    a.resume(); assert len(a.entries()) == 2, 'Neuer Eintrag kommt nicht an'
    a.click('[data-act="close"]'); a.click('[data-act="prev"]'); a.click('[data-act="del"]'); a.click('[data-act="del"]'); a.wait(4000)
    c.resume(); assert len(c.entries()) == 1, 'Löschung kommt nicht an'
    assert 'ok' in a.pg.evaluate("document.getElementById('sdot').className")
    return a, c, code


def test_recovery(b, url, gh):
    """Passwort vergessen (Code), Passwort ändern, neuer Code"""
    a, c, code = test_sync(b, url, gh)
    d = App(b, url, gh); d.click('[data-act="jforgot"]'); d.wait(300)
    d.fill('#sycode', code.lower()); d.fill('#sypw', 'neuesPasswort'); d.fill('#sypw2', 'neuesPasswort'); d.click('#syform .btn'); d.wait(3500)
    assert d.entries() == c.entries()
    e = App(b, url, gh); e.fill('#jpw', 'passwort123'); e.click('#jform .btn'); e.wait(2000)
    assert e.text('#jmsg') == 'Falsches Passwort.', 'Altes Passwort geht noch'
    e.fill('#jpw', 'neuesPasswort'); e.click('#jform .btn'); e.wait(3500); assert e.entries() == c.entries()
    a.click('[data-act="settings"]'); a.click('[data-act="sychpw"]'); a.fill('#sypw', 'drittesPw'); a.fill('#sypw2', 'drittesPw'); a.click('#syform .btn'); a.wait(3000)
    f = App(b, url, gh); f.fill('#jpw', 'drittesPw'); f.click('#jform .btn'); f.wait(3500); assert f.entries() == c.entries()
    a.click('[data-act="syrec"]'); a.click('[data-act="syrecgo"]'); a.wait(2500)
    assert a.text('#rcode') != code
    return a


def test_backup(b, url, gh):
    """Backup herunterladen und wieder einlesen"""
    a = App(b, url, gh); a.skip_pin()
    a.click('[data-mood="7"]'); a.click('[data-prop="Gym"]'); a.wait(700)
    a.click('[data-act="settings"]')
    with a.pg.expect_download() as dl: a.click('[data-act="backup"]')
    path = dl.value.path()
    a.click('[data-act="wipe"]'); a.click('[data-act="wipe"]'); a.wait(200)
    assert a.entries() == []
    a.pg.set_input_files('#file', path); a.wait(500)
    assert len(a.entries()) == 1 and 'geladen' in a.text('#bst')
    return a


TESTS = {'entry': test_entry, 'views': test_views, 'pin': test_pin, 'pinforgot': test_pin_forgot_clears_sync,
         'sync': test_sync, 'recovery': test_recovery, 'backup': test_backup}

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
