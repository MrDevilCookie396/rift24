# Riftbound Arena – Quellcode

Build: `node build.js` → `dist/riftbound.html` (eine Datei, keine Abhängigkeiten).
Android: `dist/riftbound.html` nach `app/src/main/assets/index.html` kopieren, versionCode erhöhen, pushen → GitHub Actions baut die APK (Release `latest`).
Tests: `test/rules*.test.js`, `tools/cardprobe.js --all-errors`, `test/bot.js --games 1` (Playwright), siehe docs/AGENTS.md.
Tiermodelle: Quaternius „Ultimate Monsters“ (CC0), siehe assets/monsters/License.txt.
