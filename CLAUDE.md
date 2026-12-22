# Hinweise für Claude

Aarons persönliche Mood-App. Aufbau, Datenformat und Abläufe stehen in `README.md`. Entscheidungen, offene Punkte und was am Handy zu prüfen ist, stehen in `NOTIZEN.md`.

## Arbeitsweise

- Sprache: Deutsch, auch in der App, in Commit-Nachrichten und Code-Kommentaren.
- Aaron hat erlaubt, Änderungen an diesem Repository ohne Rückfrage zu committen und auf `main` zu pushen. GitHub Pages veröffentlicht `main` automatisch.
- Kein Build-Schritt, keine Frameworks, keine Abhängigkeiten zur Laufzeit. Reine ES-Module.
- Design: minimalistisch und gemütlich (Beige, Papier), Schrift Figtree, Notizbuch auf „Heute“ in Caveat, Überschriften in Newsreader, Bewertungsfarben `--c1` bis `--c10`. Neue Teile an bestehende Klassen in `css/app.css` anlehnen.
- Zu Beginn jedes Chats `NOTIZEN.md` lesen. Nach einer Entscheidung, einer neuen Idee oder einer Rückmeldung vom Handy gleich anpassen: kurz halten, Erledigtes löschen.

## Vor jedem Push

1. `python3 tests/test_app.py` – alle Tests müssen bestehen. Für neue Funktionen einen Test ergänzen.
2. `node scripts/release.mjs` – neue Versionsnummer, damit Handys keine alten Dateien mischen.
3. Commit mit kurzer deutscher Nachricht, dann `git push origin HEAD:main`.

## Nicht kaputt machen

- Speicher-Schlüssel in `KEYS` (`js/config.js`) und das Datenformat in `store.js` nur mit Umstellungscode für alte Daten ändern. Auf Aarons Geräten liegen echte Einträge.
- Firestore-Dokumentformat in `firebase.js`/`account.js`: Änderungen müssen alte Dokumente weiter lesen können. Neue Felder nur zusätzlich.
- Abmelden muss lokale Einträge löschen, sonst sieht das nächste Konto auf dem Gerät fremde Einträge.
- Niemals Passwörter, Tokens, E-Mail-Adressen oder echte Einträge ins Repository schreiben. Der Code ist öffentlich. (Der Firebase-`apiKey` ist kein Geheimnis und darf rein.)
- Nutzertexte immer mit `esc()` in HTML einsetzen.
