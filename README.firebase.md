# Speech OS Firebase Authentication

- Firebase-project: `speech-os` (Spark), webapp: Speech OS Web.
- Productie: https://speech.jamaldrenthe.com op Cloudflare Pages.
- Zet `VITE_FIREBASE_API_KEY` in de Cloudflare Pages-buildomgeving op de publieke webconfiguratiesleutel van deze Firebase-webapp. Een nieuwe build is nodig na een wijziging.
- De Pages Function en de Express-server accepteren uitsluitend Firebase ID-tokens voor `speech-os`. De Gemini-sleutel blijft uitsluitend server-side.
- De bestaande Firebase CLI-aliassen zijn niet aangepast. Deze rollout vereist de specifieke Firestore-regels hieronder; niet Firebase Hosting of Storage.

## Aanvragen en beheer
- Gebruik in Firebase-project `speech-os` de standaard Firestore-database en publiceer uitsluitend `firestore.speech-os.rules` (CLI: `firebase deploy --config firebase.speech-os.json --project speech-os --only firestore:rules`).
- Een gebruiker verifieert het e-mailadres via **Ik heb mijn e-mail bevestigd**, vult zo nodig het profiel aan en kiest **Verstuur mijn aanvraag**. SpeechOS schrijft een aanvraag met status `pending`. Alleen het eigen statusdocument is leesbaar voor de aanvrager.
- Het account `info@jamaldrenthe.com` krijgt beheertoegang zodra de mailbox via Firebase geverifieerd is. In **Aanvragen beheren** kan het account aanvragen goedkeuren, weigeren en bestaande toegang intrekken. Er is geen statisch wachtwoord of serviceaccountsleutel.
- Na goedkeuring staat de klant onder **Facturen en toegang**. De beheerder maakt/verstuurt de factuur buiten SpeechOS en kiest pas na ontvangst **Factuurbetaling noteren**. Met de einddatum (inclusief, tijdzone Amsterdam) activeert of verlengt de beheerder toegang. SpeechOS verstuurt geen factuur of e-mail, verwerkt geen betaling en voert geen automatische incasso uit.
- De werkruimte en beide API-runtimes weigeren gewone gebruikers zonder expliciet bevestigde geldige betaalperiode. Een legacy-document met alleen `approved` geeft geen toegang; registreer uitsluitend bestaande, aantoonbaar betaalde periodes. Administratieve toegang blijft onafhankelijk.
- Rol eerst de geteste `firestore.speech-os.rules` uit en aansluitend de Pages-versie; verifieer op de productie-URL met een toegelaten testfixture en zonder echte factuur of betaling.

## Google-login
- In Firebase Authentication staan E-mail/wachtwoord en Google aan. Google is binnen SpeechOS uitsluitend toegestaan voor `info@jamaldrenthe.com` en `js.drenthe@gmail.com`. Beide API-runtimes en Firestore controleren de aanmeldmethode onafhankelijk van het formulier.
- Het geverifieerde beheerdersaccount heeft geen SpeechOS-generatie- of abonnementslimiet. De gedeelde Gemini-quota, leverancierslimieten en eventuele kosten gelden nog wel. Het Gmail-testaccount heeft geen beheerdersrechten en vraagt op de normale manier toegang aan.

## Aanmelden en werkruimte
- `/inloggen/` en `/registreren/` zijn zelfstandige pagina's; het openbare startscherm bevat geen inlogformulier. Nieuwe aanvragers registreren met Firebase Auth en slaan een privéprofiel op in `speechProfiles/{uid}`. Zij moeten daarna hun e-mail verifiëren en goedgekeurd worden. Een beheerder kan per ontvangen aanvraag de relevante profielgegevens openen.
- Profielen synchroniseren in Firebase. Projectresultaten, transcripties, concepten en persoonlijke stemvoorkeuren blijven in de browser, gescheiden per account. Bronopnames worden niet aan de geschiedenis toegevoegd. Grotere audiobestanden moeten vanuit de editor gedownload worden.
- Geen online facturatie, globale gebruiksstatistiek of eigen API-sleuteluitgifte. Projectresultaten blijven lokaal. De accountquota hieronder tellen server-side verwerking.

## Testen voor deployment

- `npm ci && npm run lint && npm run build`
- `node --experimental-strip-types --test tests/speech-access.test.ts`
- Uitsluitend in een lokale test-checkout: `npm install --no-save --package-lock=false --ignore-scripts @firebase/rules-unit-testing@6.0.0 firebase-tools@15.39.0`.
- `./node_modules/.bin/firebase emulators:exec --config firebase.speech-os.json --project demo-speech-os --only firestore 'node scripts/test-invoice-rules.mjs'`.

## Serverzijdig Start-tegoed

- De productiewerkruimte verwacht een privé Cloudflare D1-binding genaamd `SPEECHOS_USAGE_DB` op het SpeechOS Pages-project. Maak de database alleen aan in het goedgekeurde Cloudflare-account, pas `db/speechos-usage/0001_usage.sql` toe, en koppel de binding aan de gewenste environment. Gebruik een afzonderlijke previewdatabase met synthetische accounts. Ontbrekende binding of migratie blokkeert gebruik voor klanten; admin blijft apart geverifieerd.
- Voor Node/Express: draai Node 22.14+ en stel `SPEECHOS_USAGE_SQLITE_PATH` in op een bestand op lokale persistente opslag in een deployment met één gedeelde SQLite-database. Geen SQLite-gebruik op onafhankelijke hosts zonder gedeelde consistentie. Niet ingesteld geeft dezelfde fail-closed controle.
- Quota: 60 voice-over-/dialoogaanvragen en 120 transcriptieminuten per Nederlandse kalendermaand. Een batch wordt per verwerkt item geteld; factuurverlenging reset geen verbruik. Standaardbrowser normaliseert uploads lokaal tot 16 kHz mono PCM WAV. Een bestand is maximaal 4 minuten; video vereist ondersteuning van de browser om de audiotrack te decoderen. Anders kan de klant als WAV of MP3 exporteren.
- Elke betaalde verwerking reserveert atomair in D1 vóór Gemini. Goedgekeurde Gemini-successen verbruiken tegoed; afgevangen mislukte verwerkingen geven de reservering vrij. Een onderbroken of niet-afgerekende reservering blijft uit voorzorg meetellen tot de technische oorzaak veilig is vastgesteld. De database bewaart geen opname, tekst, resultaat of factuurgegevens; alleen een uid, idempotentiesleutel, quota-gegevens en tijden.
- Bij een tijdelijk onbeschikbare database kunnen klanten niet verwerken. Inspecteer onafgerekende reserveringen voordat je ze loslaat; een reeds succesvolle of onduidelijke verwerking nooit blind vrijgeven. Geen resultaten herhalen of persoonsgegevens loggen.
- Test met `node --experimental-strip-types --test tests/speech-access.test.ts tests/usage-quota.test.ts`; dit gebruikt exact dezelfde SQL op lokale SQLite. Verifieer D1-preview met synthetische data vóór productie. Verifieer daarna gewone toegang, afgewezen en verlopen toegang, actuele quota, duurcontrole, een succesvolle en een uitgelokte mislukte verwerking, en beheerderstoegang.
