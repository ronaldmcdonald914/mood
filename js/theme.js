// Hell oder dunkel, samt Farbe der Statusleiste. Läuft als normales Skript im <head>, vor dem ersten Zeichnen.
//
// Warum nicht einfach dem System überlassen? Verlässt man die App vom Home-Bildschirm, schaltet iOS sie für die
// Vorschaubilder kurz auf das andere Design und hält sie dabei manchmal mittendrin an. Dann blieb die Statusleiste
// schwarz, obwohl die App hell war. Darum gilt ein Wechsel nur, wenn die App sichtbar ist und er kurz anhält.
(() => {
  const BAR = { light: ['#ffffff', '#fefefe'], dark: ['#111214', '#121315'] }; // = --bg in css/app.css, dazu ein kaum anderer Ton
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement, meta = document.querySelector('meta[name="theme-color"]');
  let mode = '', timer = null;

  function apply() {
    mode = dark.matches ? 'dark' : 'light';
    root.style.colorScheme = mode;
    meta.content = BAR[mode][0];
  }
  // WebKit meldet die Farbe nur weiter, wenn sie sich ändert: kurz den Nachbarton setzen, dann den richtigen
  function nudge() {
    if (document.hidden) return;
    apply();
    meta.content = BAR[mode][1];
    setTimeout(() => { meta.content = BAR[mode][0]; }, 80);
  }
  apply();
  dark.addEventListener?.('change', () => { clearTimeout(timer); timer = setTimeout(() => { if (!document.hidden) apply(); }, 250); });
  const back = () => { if (!document.hidden) { setTimeout(nudge, 50); setTimeout(nudge, 600); } };
  document.addEventListener('visibilitychange', back);
  addEventListener('pageshow', (e) => { if (e.persisted) back(); });
})();
