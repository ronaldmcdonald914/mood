// Feste Einstellungen der App: Skala, Standardlisten, Schwellen.
// Wer Texte oder Standardoptionen ändern will, macht das hier.

// Version der geladenen Dateien (setzt scripts/release.mjs als ?v=…), steht auf der PIN-Sperre und in den Einstellungen
export const VERSION = new URL(import.meta.url).searchParams.get('v') || '–';

// Bewertung 1 bis 10
export const MOOD_LABELS = ['', 'Furchtbar', 'Sehr schlecht', 'Schlecht', 'Mäßig', 'Geht so', 'Okay', 'Gut', 'Sehr gut', 'Großartig', 'Perfekt'];
export const ENERGY_LABELS = ['', 'Leer', 'Müde', 'Normal', 'Fit', 'Voll'];
export const BAD = 4;   // 1 bis 4: App fragt "Warum war der Tag nicht so gut?"
export const GOOD = 8;  // 8 bis 10: App fragt "Was hat den Tag gut gemacht?"
export const tier = (m) => !m ? '' : m <= BAD ? 'bad' : m >= GOOD ? 'good' : 'mid';

// Firebase-Projekt für Konten und Online-Speicher. Diese Werte sind nicht geheim
// (stehen bei jeder Firebase-Web-App im Code); geschützt wird über die Firestore-Regeln.
export const FIREBASE = { apiKey: 'AIzaSyBnvzBt0n3xTPNQMtK1-nRY4OCjDl3TaCs', projectId: 'mood-e10b1' };

// Früherer Online-Speicher auf GitHub. Wird nur noch einmalig beim Umzug gelesen.
export const LEGACY_REPO = 'mood-daten';

// Version der Standardlisten. Hochzählen, wenn sich DEFAULTS.props ändern soll
// und bestehende Geräte die neuen Eigenschaften übernehmen sollen.
export const SETTINGS_VERSION = 3;

export const DEFAULTS = {
  v: SETTINGS_VERSION,
  props: [
    { name: 'Schule und Arbeit', items: ['Schule', 'Lange Schule', 'Früh Schluss', 'Freistunde', 'Gelernt', 'Klausur geschrieben', 'Krank gemacht', 'Arbeiten', 'Ferien'] },
    { name: 'Leute', items: ['Mit Freunden getroffen', 'Telefoniert', 'Function', 'Zeit allein'] },
    { name: 'Sport und Körper', items: ['Gym', 'Joggen', 'Spazieren', 'Ausgeschlafen', 'Zu spät ins Bett', 'Gesund gegessen', 'Fast Food', 'Krank'] },
    { name: 'Freizeit', items: ['Serie oder Film', 'Gelesen', 'Musik gehört', 'Draußen', 'Schach', 'Sudoku'] },
    { name: 'Sonstiges', items: ['Viel am Handy', 'Wenig Handy', 'Gutes Wetter', 'Regen', 'Unterwegs', 'Geld ausgegeben', 'Alkohol', 'Energydrink', 'Abholen lassen', 'Zimmer aufgeräumt', 'Zuhause geblieben', 'Spät nach Hause'] },
  ],
  // Bei diesen Eigenschaften erscheint "mit wem?"
  who: ['Mit Freunden getroffen', 'Telefoniert', 'Function', 'Gym', 'Joggen', 'Spazieren'],
  whoV: 1, // Gym, Joggen, Spazieren sind schon ergänzt (siehe upgradeWho in store.js)
  bad: ['Stress', 'Schlechte Note', 'Zu viel Schule', 'Streit', 'Ärger zu Hause', 'Einsam gefühlt', 'Zu wenig Schlaf', 'Krank oder Schmerzen', 'Langeweile', 'Unproduktiv', 'Überfordert', 'Enttäuscht worden', 'Zu viel Handy', 'Schlechtes Wetter', 'Sport lief schlecht', 'Sorgen gemacht'],
  good: ['Zeit mit Freunden', 'Gute Note', 'Etwas geschafft', 'Sport gemacht', 'Ausgeschlafen', 'Entspannt', 'Etwas Neues erlebt', 'Gelacht', 'Zeit mit Familie', 'Hobby genossen', 'Gutes Wetter', 'Komplimente bekommen', 'Produktiv', 'Gutes Essen', 'Frei gehabt'],
  emotions: ['Glücklich', 'Ruhig', 'Dankbar', 'Motiviert', 'Stolz', 'Verliebt', 'Gestresst', 'Müde', 'Genervt', 'Traurig', 'Ängstlich', 'Einsam', 'Gelangweilt', 'Wütend'],
};

// Auswahl "mit wem?": Eintrag für "ohne andere" und Eigenschaften, bei denen er nicht angeboten wird
export const ALONE = 'Alleine';
export const NEVER_ALONE = ['Mit Freunden getroffen', 'Telefoniert', 'Function'];

// Schlüssel im Browser-Speicher (localStorage). Nicht umbenennen, sonst sind
// gespeicherte Daten auf den Geräten nicht mehr auffindbar.
export const KEYS = {
  data: 'mood10.v1',        // Einträge und Einstellungen
  pin: 'mood10.pin',        // PIN (nur als Hash)
  pinAsked: 'mood10.pinAsked',
  drafts: 'mood10.entwuerfe',     // angefangene Tage ohne Bewertung (nur auf diesem Gerät)
  session: 'mood10.session',      // Anmeldung (Firebase-Tokens)
  accountAsked: 'mood10.accountAsked', // Konto-Dialog schon einmal gezeigt
  // Alt (GitHub-Speicher), nur noch für den Umzug und zum Aufräumen:
  sync: 'mood10.sync',
  joinAsked: 'mood10.joinAsked',
  mail: 'mood10.mail',
};
