# Speech OS Firebase Authentication

- Firebase-project: `speech-os` (Spark), webapp: Speech OS Web.
- Productie: https://speech.jamaldrenthe.com op Cloudflare Pages.
- Zet `VITE_FIREBASE_API_KEY` in de Cloudflare Pages-buildomgeving op de publieke webconfiguratiesleutel van deze Firebase-webapp. Een nieuwe build is nodig na een wijziging.
- De Pages Function en de Express-server accepteren uitsluitend Firebase ID-tokens voor `speech-os`. De Gemini-sleutel blijft uitsluitend server-side.
- De bestaande Firebase CLI-aliassen zijn niet aangepast. Deze login-rollout vereist geen Firebase Hosting, Firestore of Storage-deployment.
