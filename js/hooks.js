// Verbindungsstellen zwischen den Modulen.
// main.js setzt diese Funktionen beim Start. So können z. B. store.js und account.js
// eine Neuzeichnung oder eine Synchronisierung anstoßen, ohne main.js zu importieren
// (das würde sonst zu Kreis-Importen führen).
export const hooks = {
  render() {},        // aktuelle Ansicht neu zeichnen
  refresh() {},       // neu zeichnen, ohne ein Feld zu stören, in dem gerade getippt wird
  afterSave() {},     // nach jedem Speichern (startet die Synchronisierung)
  syncBar() {},       // Farbe der iPhone-Statusleiste anpassen
};
