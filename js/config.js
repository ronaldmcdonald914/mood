// Feste Einstellungen der App: Skala, Standardlisten, Schwellen.
// Wer Texte oder Standardoptionen ändern will, macht das hier.

// Bewertung 1 bis 10
export const MOOD_LABELS = ['', 'Furchtbar', 'Sehr schlecht', 'Schlecht', 'Mäßig', 'Geht so', 'Okay', 'Gut', 'Sehr gut', 'Großartig', 'Perfekt'];
export const ENERGY_LABELS = ['', 'Leer', 'Müde', 'Normal', 'Fit', 'Voll'];
export const BAD = 4;   // 1 bis 4: App fragt "Warum war der Tag nicht so gut?"
export const GOOD = 8;  // 8 bis 10: App fragt "Was hat den Tag gut gemacht?"
export const tier = (m) => !m ? '' : m <= BAD ? 'bad' : m >= GOOD ? 'good' : 'mid';

// Name des Daten-Repositorys für den Online-Speicher
export const DATA_REPO = 'mood-daten';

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
  who: ['Mit Freunden getroffen', 'Telefoniert', 'Function'],
  bad: ['Stress', 'Schlechte Note', 'Zu viel Schule', 'Streit', 'Ärger zu Hause', 'Einsam gefühlt', 'Zu wenig Schlaf', 'Krank oder Schmerzen', 'Langeweile', 'Unproduktiv', 'Überfordert', 'Enttäuscht worden', 'Zu viel Handy', 'Schlechtes Wetter', 'Sport lief schlecht', 'Sorgen gemacht'],
  good: ['Zeit mit Freunden', 'Gute Note', 'Etwas geschafft', 'Sport gemacht', 'Ausgeschlafen', 'Entspannt', 'Etwas Neues erlebt', 'Gelacht', 'Zeit mit Familie', 'Hobby genossen', 'Gutes Wetter', 'Komplimente bekommen', 'Produktiv', 'Gutes Essen', 'Frei gehabt'],
  emotions: ['Glücklich', 'Ruhig', 'Dankbar', 'Motiviert', 'Stolz', 'Verliebt', 'Gestresst', 'Müde', 'Genervt', 'Traurig', 'Ängstlich', 'Einsam', 'Gelangweilt', 'Wütend'],
};

// Schlüssel im Browser-Speicher (localStorage). Nicht umbenennen, sonst sind
// gespeicherte Daten auf den Geräten nicht mehr auffindbar.
export const KEYS = {
  data: 'mood10.v1',        // Einträge und Einstellungen
  pin: 'mood10.pin',        // PIN (nur als Hash)
  pinAsked: 'mood10.pinAsked',
  sync: 'mood10.sync',      // Online-Speicher: Repo, Zugangsschlüssel, Datenschlüssel
  joinAsked: 'mood10.joinAsked',
  mail: 'mood10.mail',      // E-Mail-Adresse für den Wiederherstellungscode
};
