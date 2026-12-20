# Mood

Persönlicher Stimmungstracker als Web-App. Jeden Tag auf einer Skala von 1 bis 10 bewerten, Gründe, Eigenschaften, Energie, Schlaf, Gefühle und Notizen festhalten, dazu Kalender, Jahr in Pixeln, Statistiken und ein durchsuchbares Tagebuch.

**Live:** https://ronaldmcdonald914.github.io/mood/

Die App ist eine reine statische Website (HTML, CSS, JavaScript) ohne Server und ohne Build-Schritt. Einträge liegen im Browser des Geräts. Optional werden sie verschlüsselt in einem zweiten Repository (`mood-daten`) gespeichert und so auf allen Geräten abgeglichen.

## Aufbau

```
index.html             Gerüst: Kopf, Navigation, Sperrbildschirm, Dialoge
manifest.webmanifest   Name und Symbol für den Home-Bildschirm
css/app.css            Alle Styles, nach Bereichen gegliedert
fonts/                 Schrift Figtree (OFL-Lizenz), lokal statt von Google
icons/                 App-Symbole
js/
  main.js              Einstieg: Zeichnen, Klicks/Eingaben verteilen, Start
  config.js            Skala, Schwellen, Standardlisten, Speicher-Schlüssel
  store.js             Einträge und Einstellungen im Browser, Backup, CSV
  draft.js             Oberflächen-Zustand und gerade bearbeiteter Tag
  lock.js              PIN-Sperre
  sync.js              Online-Speicher (Tresor, Zusammenführen, Synchronisieren)
  crypto.js            Verschlüsselung (AES-GCM, PBKDF2), Wiederherstellungscode, PIN-Hash
  github.js            Lesen und Schreiben von Dateien über die GitHub-API
  scale.js             Farben und Gesichter zur Bewertung
  util.js              Datum, Text, kleine Helfer
  hooks.js             Verbindungsstellen zwischen Modulen (gegen Kreis-Importe)
  views/
    today.js           Ansicht „Heute“
    calendar.js        Ansicht „Kalender“
    stats.js           Ansicht „Statistik“ mit Verlaufskurve
    journal.js         Ansicht „Tagebuch“
    settings.js        Einstellungen (Listen, Online-Speicher, PIN, Backup)
tests/test_app.py      Automatische Tests im Browser (GitHub wird simuliert)
scripts/release.mjs    Neue Versionsnummer in alle Dateiverweise schreiben
```

**Datenfluss:** Eine Ansicht (`views/*.js`) baut nur HTML aus den Daten. Klicks landen in `main.js` (bzw. `handle…Click` in `lock.js` und `views/settings.js`), ändern `ui.draft` oder `S` und lassen neu zeichnen. Gespeichert wird über `store.js`, danach startet automatisch die Synchronisierung.

## Datenformat

Im Browser (`localStorage`, Schlüssel `mood10.v1`):

```js
{
  entries:  { "2026-12-20": { date, mood, reasons[], props[], who{}, energy, sleep, emotions[], highlight, note, updated } },
  deleted:  { "2026-12-19": 1766200000000 },   // gelöschte Tage (für die Synchronisierung)
  settings: { v, props:[{name, items[]}], who[], bad[], good[], emotions[] },
  setTs:    1766200000000                       // letzte Änderung an settings
}
```

- `mood` 1–10, `energy` 0–5 (0 = nicht eingetragen), `sleep` Stunden oder `null`
- `who` ordnet einer Eigenschaft Namen zu, z. B. `{ "Telefoniert": "Lena, Max" }`
- `updated` ist der Zeitstempel der letzten Änderung. Bei der Synchronisierung gewinnt pro Tag der neueste Stand.

Weitere Schlüssel: `mood10.pin` (PIN-Hash), `mood10.sync` (Verbindung zum Online-Speicher), `mood10.mail` (E-Mail für den Code), `mood10.pinAsked`, `mood10.joinAsked`. Siehe `KEYS` in `js/config.js`. **Diese Namen nicht ändern**, sonst finden die Geräte ihre Daten nicht mehr.

## Online-Speicher

Repository `mood-daten` (öffentlich, Inhalt verschlüsselt):

- `vault.json`: Tresor. Ein zufälliger Datenschlüssel, einmal mit dem Passwort und einmal mit dem Wiederherstellungscode verpackt (PBKDF2, 310 000 Runden, AES-GCM). Dazu der GitHub-Zugangsschlüssel, verschlüsselt mit dem Datenschlüssel.
- `data.json`: alle Einträge, verschlüsselt mit dem Datenschlüssel.

Neues Gerät: Passwort → Datenschlüssel entpacken → Zugangsschlüssel entschlüsseln → Daten laden. Passwort vergessen: Code → neues Passwort. Details in `js/sync.js`.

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
| Standard-Eigenschaften, Gründe, Gefühle | `DEFAULTS` in `js/config.js` (für bestehende Geräte zusätzlich `SETTINGS_VERSION` hochzählen) |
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
- Daten über 1 MB: `data.json` wächst um etwa 150 KB pro Jahr; Lesen großer Dateien ist schon eingebaut, beim Schreiben nach einigen Jahren prüfen
