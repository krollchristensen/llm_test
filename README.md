# Tal til ESP32 med lokal LLM

Dette eksempel bruger din **eksisterende ESP32-S3-sketch fra esp32-iot** uændret. Den indbyggede RGB på GPIO48 henter fortsat farven via `GET /api/rgb` hvert cirka 2. sekund. DHT11 kan stadig sende til `POST /api/sensor`.

## Start på Windows

1. Installer Node.js 22+ og Ollama.
2. Hent modellen én gang: `ollama pull qwen2.5:0.5b`.
3. Kontrollér Ollama: `ollama list`. Ollama kører normalt automatisk på Windows.
4. Åbn PowerShell i denne mappe og kør: `node server.mjs`.
5. Åbn `http://localhost:3000` i Chrome eller Edge. Giv tilladelse til mikrofonen.
6. Sig fx **"Tænd den røde LED"** eller skriv kommandoen i tekstfeltet.

## ESP32

- Brug den ESP32-kode, der allerede virker med `esp32-iot`.
- `server`-variablen i Arduino skal pege på **PC'ens lokale IPv4-adresse**, fx `http://192.168.1.92:3000`, ikke `localhost`.
- PC og ESP32 skal være på samme netværk, og Windows-firewall skal tillade Node.js på privat netværk.
- Stop den oprindelige Node-server før du starter denne: begge bruger port 3000.
- Den interne RGB på GPIO48 kræver ingen eksterne komponenter.

## Hvad sker der?

PC-mikrofon → browserens talegenkendelse → `POST /api/speak` → Ollama på PC'en → farvevalidering → `GET /api/rgb` → ESP32's indbyggede RGB-LED.

Den lokale LLM fortolker teksten. **Browserens talegenkendelse kan bruge en ekstern tjeneste og kræve internet.** Brug tekstfeltet, hvis browseren eller mikrofonen ikke understøttes.

## Fejlfinding

- **Ollama virker ikke:** Test `ollama run qwen2.5:0.5b "Skriv hej"`, eller start tjenesten.
- **ESP32 skifter ikke farve:** Test `http://DIN-PC-IP:3000/api/rgb` fra en anden enhed på netværket; kontrollér IP, firewall og ESP32 Serial Monitor.
- **Ingen talegenkendelse:** Brug Chrome/Edge og åbn siden via `http://localhost:3000` på PC'en. Brug ellers tekstfeltet.
- **Modellen svarer langsomt:** Første kald kan tage længere tid, fordi modellen skal indlæses.

## Bemærkning

Dette er en separat demonstrationsserver. Den erstatter midlertidigt den oprindelige server, men bruger samme RGB- og sensorendpoints. `POST /api/rgb` og `/api/auto` fra den gamle brugerflade er ikke med. Ingen ekstra npm-pakker er nødvendige.
