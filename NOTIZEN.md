# Notizen

Kurzer Stand für neue Chats: was entschieden ist, was offen ist, was noch am Handy geprüft werden muss.
Höchstens eine Seite. Erledigtes löschen statt sammeln, die Geschichte steht in Git. Keine privaten Daten, der Code ist öffentlich.

## Entschieden

**Stil**
- Gemütlich und minimalistisch: Beige, Papier, Handschrift. Der verspielte Entwurf (Planet, Stadt, Landschaft) wurde verworfen.
- Keine Emojis, keine Smileys, keine Belohnungen oder Spiel-Elemente. App-Symbol: Stift auf Beige, ohne Block.
- „Heute“ beginnt mit Tagebuch, dann „Über den Tag“, dann Bewertung. Tagebuch und „Über den Tag“ sind getrennte Blätter.

**Heute**
- Tagebucheintrag: Das Blatt füllt genau den Bildschirm bis zur Navigation, auch leer und beim Schreiben. Längerer Text scrollt darin wie in der Zeitleiste. Verworfen: Aufklappen beim Antippen, Mitscrollen der ganzen Seite.
- Bewertung als Lineal zum Schieben. Energie als fünf Balken im Verlauf „Abendlicht“, antippen oder darüberziehen.
- „Über den Tag“: Papierschnipsel an einer Zeitleiste mit Punkten. Auf „Heute“ höchstens drei sichtbar, ältere durch Scrollen.
  Ohne Momente nur ein Schnipsel ohne Punkt und Uhrzeit.
- Detailseite „Über den Tag“: gleiches Schreibblatt plus Uhrzeit, Liste füllt die Seite und nur sie scrollt, nach rechts wegwischen geht zurück.
- Momente können eine Bewertung und Gefühle haben, freiwillig und nur auf der Detailseite einzugeben. Geht auch ohne Text: Dann stehen an der Zeitleiste nur farbig unterlegte Wörter und die Zahl, ohne Zettel und ohne Symbole. Bei Momenten mit Text zeigt „Heute“ davon nichts, das Tagebuch im aufgeklappten Blatt schon. In Statistik und Kalender zählen sie nicht.
- Eigener Schreibstrich in der Handschrift, er muss immer zu sehen sein.
- „Mit wem?“ als eigenes kleines Fenster mit Namen. Tippen daneben schließt nur das Fenster.
- Ein nicht abgeschickter Moment bleibt beim Neuzeichnen und beim Blättern zu einem anderen Tag im Feld stehen.

**Tagebuch**
- Zeitleiste mit Punkten in der Farbe des Tages, daran linierte Blätter in Handschrift. Tage ohne Text haben kein Blatt.
- Zu: nur der Tagebucheintrag (höchstens sechs Zeilen) und klein ein paar Angaben. Antippen klappt auf: ganzer Text, Momente, Gründe, Eigenschaften, „Bearbeiten“.

**Statistik**
- Ganz oben Streaks für selbst gewählte Eigenschaften: schlichte Kreise mit Zahl und kleiner Flamme (Flamme ausdrücklich gewünscht, Ausnahme von „keine Spiel-Elemente“). Verworfen: Strichliste, Abreißkalender, Bänder, Jahresringe.
- Kreis antippen = heute eintragen, halten (0,5 s) = Monatsfenster, halten und ziehen = Reihenfolge. Im Fenster Tag halten (0,7 s, füllt sich langsam) = nachtragen oder zurücknehmen.
- Flamme klein in der Kopfzeile, auf allen vier Seiten: Tage in Folge mit Tagebucheintrag (Momente zählen nicht).
- Vorgeschlagen, nicht gewählt: Wochenziel, Pausentag, Krank als Pause, umgekehrte Streaks, Zahl auf „Heute“, Tage pro Monat.
- Darunter Abschnitte zum Aufklappen (zuerst Personen, dann Häufigkeit), darin je Zeile eine Karte. Personen sind Aaron am wichtigsten, Gefühle etwas, Energie kaum (deshalb nicht mehr ausgewertet).
- Personen und Eigenschaften direkt im Abschnitt ausblenden („Bearbeiten“), nicht in den Einstellungen. Gilt nur für die Statistik, dort überall. Ausgeblendete lassen sich ansehen, ohne sie wieder einzublenden.
- Verglichen wird immer „mit“ gegen „ohne“ (nicht gegen den Gesamtschnitt), ab 5 Tagen je Seite, Zufall durch Mischen geprüft. „Ohne“ zählt erst ab dem ersten Mal und nur an Tagen mit Eigenschaften. Formulierungen dürfen keine Ursache behaupten.
- Später, wenn mehr Tage da sind: Besonderheiten je Kategorie (Tag vor der Prüfung, Häufigkeit pro Woche und Bewertung).

**Einstellungen und Listen**
- Reihenfolge nur in den Einstellungen änderbar: Kategorien 0,4 s halten, Eigenschaften 0,15 s. Nicht zwischen Kategorien ziehen.
- Standardlisten sind allgemein gehalten, zum Teilen mit Freunden. Sie gelten nur für neue Nutzer, angepasste Listen bleiben.

**Konto**
- Online-Einträge sind verschlüsselt, in der Firebase-Konsole ist nichts zu erkennen. Der Schlüssel liegt im Konto, damit nach „Passwort vergessen“ alles wieder da ist. Auch Tage ohne Bewertung werden abgeglichen (sonst zeigen Streaks und Flamme je Gerät andere Zahlen). Nur auf dem Gerät bleiben PIN und ein nicht abgeschickter Moment. Verworfen: Ersatzcode und Schlüssel nur mit Passwort. Freunden nicht versprechen, dass Mitlesen unmöglich ist.

## Offen

- Tagebuch zeigt nur die neuesten 400 Tage (`MAX_SHOWN` in `journal.js`), ältere findet nur die Suche. Ändern?
- Moment, der auf „Heute“ an einem vergangenen Tag geschrieben wird, bekommt die jetzige Uhrzeit und steht deshalb immer ganz unten. So lassen?
- In der Firebase-Konsole prüfen, ob die Zugriffsregeln aus der README wirklich eingetragen sind.
- App Store, später: Capacitor (ein Code für iPhone und Android) oder Swift mit iCloud (nur Apple). Noch nicht entschieden. Zuerst die Web-App mit Freunden testen.

## Am iPhone oder iPad zu prüfen

Getestet wird in Chromium, kein echtes iPhone (Paket `webkit2gtk-driver` hilft: gleiche Technik wie Safari). Rückmeldung steht noch aus zu:
- Abgleich: auf iPhone etwas eintragen, App sofort schließen, iPad öffnen: da? Beide offen: kommt es in etwa 30 Sekunden an?
- Verschlüsselung: App auf jedem Gerät einmal öffnen, dann in der Firebase-Konsole nachsehen: nur noch `e-…` und `schluessel`?
- Tagebucheintrag: füllt das Blatt genau den Bildschirm? Bleibt die Zeile beim Schreiben mit offener Tastatur zu sehen?
- Energie-Balken: hängt das Ziehen noch?
- Seite „Über den Tag“: Wegwischen (in Safari auch ganz vom linken Rand) und Ansicht mit offener Tastatur
- Schreibstrich: nur einer zu sehen, folgt er beim Verschieben mit der Leertaste? Springen Wort und Strich beim Löschen gemeinsam in die obere Zeile (nur in Safari ein Thema, in WebKit behoben)?
- Reihenfolge ändern: Haltezeiten angenehm?
- Streaks: Tippen, Halten und Ziehen gut zu unterscheiden? Im Monatsfenster Halten ohne Textlupe, Wischen flüssig?
- Statistik: Karten verständlich? Fehlt etwas, ist etwas zu viel?
