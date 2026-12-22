# Mood

Persönlicher Stimmungstracker als Web-App. Jeden Tag auf einer Skala von 1 bis 10 bewerten, Gründe, Eigenschaften, Energie, Schlaf, Gefühle und Notizen festhalten, dazu Kalender, Jahr in Pixeln, Statistiken und ein durchsuchbares Tagebuch.

**Live:** https://ronaldmcdonald914.github.io/mood/

Die App ist eine reine statische Website (HTML, CSS, JavaScript) ohne eigenen Server und ohne Build-Schritt. Einträge liegen im Browser des Geräts. Mit einem Konto (E-Mail und Passwort, über Firebase) werden sie zusätzlich online verschlüsselt gespeichert und auf allen Geräten abgeglichen.

## Aufbau

```
index.html             Gerüst: Kopf, Navigation, Sperrbildschirm, Dialoge
manifest.webmanifest   Name und Symbol für den Home-Bildschirm
css/app.css            Alle Styles, nach Bereichen gegliedert
fonts/                 Schriften Figtree, Caveat, Newsreader, Courier Prime (OFL-Lizenz), lokal statt von Google
icons/                 App-Symbole (icon-…) und das kleine Symbol im Browser-Tab (favicon…)
js/
  theme.js             Hell/dunkel und Farbe der iPhone-Statusleiste (läuft vor allem anderen)
  main.js              Einstieg: Zeichnen, Klicks/Eingaben verteilen, Start
  config.js            Skala, Schwellen, Standardlisten, Speicher-Schlüssel
  store.js             Einträge und Einstellungen im Browser, Backup, CSV
  draft.js             Oberflächen-Zustand und gerade bearbeiteter Tag
  lock.js              PIN-Sperre
  account.js           Konto: Anmelden, Abmelden, Synchronisieren, Zusammenführen
  firebase.js          Firebase Authentication und Firestore über REST (ohne Bibliothek)
  vault.js             Verschlüsselung der Online-Einträge, Datenschlüssel, Ersatzcode
  legacy.js            Einmaliger Umzug vom früheren GitHub-Speicher
  crypto.js            PIN-Hash, Entschlüsseln für den Umzug
  github.js            Lesen einer Datei über die GitHub-API (nur Umzug)
  scale.js             Farben zur Bewertung
  util.js              Datum, Text, kleine Helfer
  gesture.js           Gemeinsame Helfer für Wischen und Ziehen
  hooks.js             Verbindungsstellen zwischen Modulen (gegen Kreis-Importe)
  views/
    icons.js           Symbole, die in mehreren Ansichten vorkommen
    today.js           Ansicht „Heute“: Notizbuch (Tagebucheintrag, Momente), Bewertung, Eigenschaften
    torn.js            Zerrissene Papierschnipsel für die Zeitleiste der Momente
    momentlist.js      Zeigt auf „Heute“ höchstens drei Momente, ältere durch Scrollen
    power.js           Energie-Balken, antippen oder darüberziehen
    sort.js            Reihenfolge ändern: gedrückt halten und ziehen (Einstellungen)
    swipeback.js       „Über den Tag“ nach rechts wegwischen
    ruler.js           Lineal zum Bewerten
    caret.js           Eigener Schreibstrich, der nicht in die Handschrift schneidet
    moments.js         Ansicht „Über den Tag“: Zeitleiste, Momente nachtragen und ändern
    timewheel.js       Eigenes Zeitrad (Stunde, Minute) als Karte
    people.js          Karte „Mit wem?“ mit der Namensliste
    calendar.js        Ansicht „Kalender“
    stats.js           Ansicht „Statistik“ mit Verlaufskurve
    journal.js         Ansicht „Tagebuch“: Blätter an einer Zeitleiste, zum Aufklappen
    account.js         Dialog: Anmelden, Konto erstellen, Passwort zurücksetzen
    settings.js        Ansicht „Einstellungen“ mit Unterseiten (Konto, Kategorien, Listen, PIN, Backup)
tests/test_app.py      Automatische Tests im Browser (GitHub und Firebase werden simuliert)
scripts/release.mjs    Neue Versionsnummer in alle Dateiverweise schreiben
```

**Datenfluss:** Eine Ansicht (`views/*.js`) baut nur HTML aus den Daten. Klicks landen in `main.js` (bzw. `handle…Click` in `lock.js` und einigen Ansichten, z. B. `views/settings.js`), ändern `ui.draft` oder `S` und lassen neu zeichnen. Gespeichert wird über `store.js`, danach startet automatisch die Synchronisierung.

## Datenformat

Im Browser (`localStorage`, Schlüssel `mood10.v1`):

```js
{
  entries:  { "2026-12-20": { date, mood, reasons[], props[], who{}, energy, sleep, emotions[], highlight, note, updated } },
  notes:    { "n-…": { id, date, t, text, updated } },  // Momente über den Tag (Schnipsel an der Zeitleiste, im Tagebuch im aufgeklappten Blatt)
  people:   { "n-p-…": { name, updated } },             // gemerkte Personen für „mit wem?“ (entfernte stehen in deleted)
  deleted:  { "2026-12-19": 1766200000000 },   // gelöschte Tage, Momente, Personen (für die Synchronisierung)
  settings: { v, props:[{name, items[]}], who[], whoV, bad[], good[], emotions[] },
  setTs:    1766200000000,                      // letzte Änderung an settings
  owner:    "uid" | null,                       // Konto, zu dem die Daten gehören
  dirty:    { "2026-12-20": true, "settings": true }, // noch hochzuladen
  srv:      "2026-12-21T13:00:00.123456Z"       // zuletzt abgeholter Serverstand
}
```

- `mood` 1–10, `energy` 0–5 (0 = nicht eingetragen), `sleep` Stunden oder `null`
- `who` ordnet einer Eigenschaft Namen zu, z. B. `{ "Telefoniert": "Lena, Max" }`
  oder `{ "Gym": "Alleine" }`. Alle Eigenschaften teilen sich die Namen, sortiert wird pro Eigenschaft nach Häufigkeit (`knownNames()`)
- `highlight` stammt von der entfernten Funktion „Highlight des Tages“: wird nicht mehr angezeigt, alte Texte bleiben gespeichert (auch im Backup)
- `updated` ist der Zeitstempel der letzten Änderung. Bei der Synchronisierung gewinnt pro Tag der neueste Stand.

Ein Tag wird erst mit Bewertung zum Eintrag. Bis dahin liegt Geschriebenes als Entwurf nur auf dem Gerät (`mood10.entwuerfe`), beim Abmelden wird es gelöscht.

Weitere Schlüssel: `mood10.pin` (PIN-Hash), `mood10.session` (Anmeldung), `mood10.key` (Datenschlüssel), `mood10.code` (Ersatzcode, bis er bestätigt ist), `mood10.pinAsked`, `mood10.accountAsked`; alt: `mood10.sync`, `mood10.joinAsked`, `mood10.mail`. Siehe `KEYS` in `js/config.js`. **Diese Namen nicht ändern**, sonst finden die Geräte ihre Daten nicht mehr.

## Konten und Online-Speicher (Firebase)

Projekt-Zugangsdaten stehen in `FIREBASE` in `js/config.js` (nicht geheim). Genutzt wird nur der kostenlose Spark-Tarif:

- **Authentication** mit E-Mail und Passwort. Passwort vergessen: Firebase schickt eine E-Mail mit Link (`sendOobCode`), dort legt man ein neues Passwort fest.
- **Firestore**: pro Konto `users/{uid}/items/{id}`, ein Dokument pro Tag, Moment, Person und für die Einstellungen (Schlüssel `2026-12-20`, `n-…`, `n-p-…`, `settings`). Jeder Moment ist ein eigenes Dokument, damit sich Geräte nicht gegenseitig Momente überschreiben. Online heißen sie `e-…`, siehe unten. Felder `json`, `updated`, `deleted`, `srv` (Serverzeit).
- Synchronisieren: Dokumente mit `srv` nach dem letzten Abruf holen, pro Tag gewinnt das höhere `updated`, dann alles aus `S.dirty` hochladen.
- Beim Anmelden kommen die Einträge des Geräts ins Konto. Beim Abmelden werden sie (nach dem Hochladen) vom Gerät gelöscht.

Firestore-Regeln (in der Firebase-Konsole):

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

### Verschlüsselung

Alles in Firestore ist auf dem Gerät verschlüsselt (`js/vault.js`, AES-GCM), auch Datum und Namen in den Dokument-Namen.

- Ein zufälliger **Datenschlüssel** pro Konto verschlüsselt alle Dokumente. Er liegt auf angemeldeten Geräten (`mood10.key`) und online im Dokument `schluessel`, dort verpackt mit dem Passwort (PBKDF2) und mit dem Ersatzcode.
- **Ersatzcode:** wird beim Einrichten einmal gezeigt, neu erstellen geht unter Einstellungen, Konto. Nötig nach dem Zurücksetzen des Passworts per E-Mail, wenn kein angemeldetes Gerät den Datenschlüssel mehr hat. Fehlt auch er, bleibt nur der Neuanfang (`startOver()`).
- **Umstellung:** Vor der Verschlüsselung angemeldete Geräte fragen einmal nach dem Passwort und synchronisieren bis dahin nicht. Unverschlüsselte Dokumente werden beim Abholen verschlüsselt neu hochgeladen und danach gelöscht.
- **Weiter sichtbar** in Firebase: E-Mail-Adresse, Anzahl der Dokumente, ungefähre Größe und Zeitpunkt der Speicherung.
- **Grenzen:** Das Passwort geht beim Anmelden (über HTTPS) an Firebase, und ein schwaches Passwort ließe sich mit viel Aufwand erraten. Auf dem Gerät selbst liegen die Einträge unverschlüsselt.

**Früher:** verschlüsselter Speicher im Repository `mood-daten`. `legacy.js` holt ihn beim ersten Anmelden einmal ab.

## Entwickeln

```bash
python3 -m http.server 8000        # dann http://localhost:8000 öffnen
python3 tests/test_app.py          # alle Tests (braucht: pip install playwright, Chrome)
node scripts/release.mjs           # vor jedem Hochladen: neue Versionsnummer
```

Ein Modul direkt als Datei (`file://`) zu öffnen funktioniert nicht, Browser laden JavaScript-Module nur über einen Webserver.

### Häufige Änderungen

| Was | Wo |
|---|---|
| Standard-Eigenschaften, Gründe, Gefühle | `DEFAULTS` in `js/config.js` (gilt nur für neue Nutzer; `SETTINGS_VERSION` hochzählen **ersetzt** die angepassten Eigenschaften auf allen Geräten) |
| Ab wann ein Tag als gut/schlecht gilt | `BAD`, `GOOD` in `js/config.js` |
| Neues Feld pro Tag | `blank()` in `js/store.js`, Anzeige in `views/today.js`, Klick/Eingabe in `main.js`, ggf. `views/journal.js`, `exportCsv()`, Statistik |
| Neue Statistik | `renderStats()` in `js/views/stats.js` |
| Farben, Abstände | `css/app.css` |
| Neue Ansicht | Datei in `js/views/`, in `VIEWS` in `main.js` eintragen, Knopf in `<nav>` in `index.html` |

## Ideen für später

- Offline-Start (Service Worker), damit die App auch ohne Internet öffnet
- Tägliche Erinnerung
- Wochen- und Monatsrückblick
- Export als PDF
