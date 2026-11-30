# Klyro – landningssida

Kund: Klyro (Ludvig Forssman, grundare) · Byggs av: Fenrac AB

## Filer
- index.html – sidan
- styles.css – Klyros designsystem (:root-tokens exakt enligt kundens mail) + sidans stil
- script.js – animationer, interaktiv app-demo och QR-kodgenerator (inga externa beroenden)

## Att göra innan lansering
1. **Butikslänkar & QR:** ändra `CONFIG` högst upp i script.js
   - `qrUrl`: tom = QR leder till sidans egen adress. Sätt gärna en smart länk som skickar iPhone→App Store, Android→Google Play.
   - `appStoreUrl`, `googlePlayUrl`
2. **Logga:** lägg i `assets/` och byt `.brand__mark` + `.brand__word` i index.html (nav + footer) samt favicon.
3. Rätterna i app-demon är exempel – byt mot riktiga från appen om kunden vill.
