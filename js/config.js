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

// Version der Standardlisten. Nur hochzählen, wenn bestehende Geräte die neuen Eigenschaften übernehmen sollen:
// Das ersetzt ihre selbst angepassten Listen! Ohne Hochzählen gelten geänderte DEFAULTS nur für neue Nutzer.
export const SETTINGS_VERSION = 3;

export const DEFAULTS = {
  v: SETTINGS_VERSION,
  props: [
    { name: 'Schule und Arbeit', items: ['Schule', 'Arbeit', 'Gelernt', 'Prüfung', 'Entfall'] },
    { name: 'Leute', items: ['Mit Freunden getroffen', 'Gruppentreffen', 'Familie', 'Telefoniert', 'Smalltalk', 'Zeit allein'] },
    { name: 'Sport und Körper', items: ['Gym', 'Fußball', 'Joggen', 'Spazieren', 'Ausgeschlafen', 'Gesund gegessen', 'Krank'] },
    { name: 'Freizeit', items: ['Serie oder Film', 'Gelesen', 'Musik gehört', 'Draußen'] },
    { name: 'Wetter', items: ['Sonnig', 'Bewölkt', 'Regen', 'Schnee'] },
    { name: 'Sonstiges', items: ['Viel am Handy', 'Aufgeräumt', 'Gereist', 'Zuhause geblieben'] },
  ],
  // Bei diesen Eigenschaften erscheint "mit wem?"
  who: ['Mit Freunden getroffen', 'Gruppentreffen', 'Telefoniert', 'Smalltalk', 'Gym', 'Fußball', 'Joggen', 'Spazieren'],
  whoV: 1, // Gym, Joggen, Spazieren sind schon ergänzt (siehe upgradeWho in store.js)
  bad: ['Stress', 'Streit', 'Zu wenig Schlaf', 'Krank', 'Einsam gefühlt', 'Langeweile', 'Überfordert', 'Sorgen gemacht'],
  good: ['Zeit mit Freunden', 'Zeit mit Familie', 'Etwas geschafft', 'Sport gemacht', 'Ausgeschlafen', 'Entspannt', 'Gelacht', 'Gutes Essen'],
  emotions: ['Glücklich', 'Ruhig', 'Dankbar', 'Motiviert', 'Stolz', 'Gestresst', 'Müde', 'Genervt', 'Traurig', 'Einsam'],
  streaks: [], // Eigenschaften, die in der Statistik als Streak gezählt werden
  hidden: [],  // in der Statistik ausgeblendet: Personen als 'Lena', Eigenschaften als 'p:Gym' (Einträge und Auswahl auf "Heute" bleiben unverändert)
};

// Auswahl "mit wem?": Eintrag für "ohne andere" und Eigenschaften, bei denen er nicht angeboten wird
export const ALONE = 'Alleine';
export const NEVER_ALONE = ['Mit Freunden getroffen', 'Gruppentreffen', 'Telefoniert', 'Smalltalk', 'Function'] /* Function: frühere Standardliste */;

// Schlüssel im Browser-Speicher (localStorage). Nicht umbenennen, sonst sind
// gespeicherte Daten auf den Geräten nicht mehr auffindbar.
export const KEYS = {
  data: 'mood10.v1',        // Einträge und Einstellungen
  pin: 'mood10.pin',        // PIN (nur als Hash)
  pinAsked: 'mood10.pinAsked',
  drafts: 'mood10.entwuerfe',     // angefangene Tage ohne Bewertung { 'JJJJ-MM-TT': Eintrag }
  moment: 'mood10.moment',        // angefangener, noch nicht abgeschickter Moment (nur auf diesem Gerät)
  session: 'mood10.session',      // Anmeldung (Firebase-Tokens)
  key: 'mood10.key',              // Datenschlüssel des Kontos { uid, kid, raw, v } (siehe vault.js)
  accountAsked: 'mood10.accountAsked', // Konto-Dialog schon einmal gezeigt
  // Alt (Ersatzcode, GitHub-Speicher), nur noch für den Umzug und zum Aufräumen:
  code: 'mood10.code',
  sync: 'mood10.sync',
  joinAsked: 'mood10.joinAsked',
  mail: 'mood10.mail',
};
