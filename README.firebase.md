# Speech OS Firebase Authentication

- Firebase-project: `speech-os` (Spark), webapp: Speech OS Web.
- Productie: https://speech.jamaldrenthe.com op Cloudflare Pages.
- Zet `VITE_FIREBASE_API_KEY` in de Cloudflare Pages-buildomgeving op de publieke webconfiguratiesleutel van deze Firebase-webapp. Een nieuwe build is nodig na een wijziging.
- De Pages Function en de Express-server accepteren uitsluitend Firebase ID-tokens voor `speech-os`. De Gemini-sleutel blijft uitsluitend server-side.
- De bestaande Firebase CLI-aliassen zijn niet aangepast. Deze login-rollout vereist geen Firebase Hosting, Firestore of Storage-deployment.

## Aanvragen en beheer
- Gebruik in Firebase-project `speech-os` de standaard Firestore-database en publiceer uitsluitend `firestore.speech-os.rules` (CLI: `firebase deploy --config firebase.speech-os.json --project speech-os --only firestore:rules`).
- Een gebruiker verifieert het e-mailadres en bevestigt dit via **Ik heb mijn e-mail bevestigd**. SpeechOS schrijft daarna een aanvraag met status `pending`. Alleen het eigen statusdocument is leesbaar voor de aanvrager.
- Het account `info@jamaldrenthe.com` krijgt beheertoegang zodra de mailbox via Firebase geverifieerd is. In **Aanvragen beheren** kan het account aanvragen goedkeuren, weigeren en bestaande toegang intrekken. Er is geen statisch wachtwoord of serviceaccountsleutel.
- Zonder geldige sessie weigert de API de aanvraag; zonder expliciete goedkeuring komt een gewone gebruiker niet bij Gemini. Beide API-runtimes voeren deze controle uit.

## Google-login
- In Firebase Authentication staan E-mail/wachtwoord en Google aan. Google is binnen SpeechOS uitsluitend toegestaan voor `info@jamaldrenthe.com` en `js.drenthe@gmail.com`. Beide API-runtimes en Firestore controleren de aanmeldmethode onafhankelijk van het formulier.
- Het geverifieerde beheerdersaccount heeft geen SpeechOS-generatie- of abonnementslimiet. De gedeelde Gemini-quota, leverancierslimieten en eventuele kosten gelden nog wel. Het Gmail-testaccount heeft geen beheerdersrechten en vraagt op de normale manier toegang aan.

## Aanmelden en werkruimte
- `/inloggen/` en `/registreren/` zijn zelfstandige pagina's; het openbare startscherm bevat geen inlogformulier. Nieuwe aanvragers registreren met Firebase Auth en slaan een privéprofiel op in `speechProfiles/{uid}`. Zij moeten daarna hun e-mail verifiëren en goedgekeurd worden. Een beheerder kan per ontvangen aanvraag de relevante profielgegevens openen.
- Profielen synchroniseren in Firebase. Projectresultaten, transcripties, concepten en persoonlijke stemvoorkeuren blijven in de browser, gescheiden per account. Bronopnames worden niet aan de geschiedenis toegevoegd. Grotere audiobestanden moeten vanuit de editor gedownload worden.
- Geen facturatie, accounttegoed, globale gebruiksstatistiek of eigen API-sleuteluitgifte: het dashboard presenteert alleen daadwerkelijk opgeslagen lokale resultaten. Voor productie-integraties zijn vertrouwde servermeting en een apart beheerd systeem nodig.
