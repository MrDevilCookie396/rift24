# QA-Bericht Riftbound Arena v12 (QA-Agent)

Tools: `node test/bot.js [--games N] [--deck id,id] [--mobile] [--shots dir] [--unstick] [--cap N]` (spielt ueber die echte UI; Exit 1 bei pageerror/console.error/Stuck/Step-Cap),
`test/shots-lib.js` (open/startAIGame/playUntil/snap/botStep), `node test/shots-tour.js [deck]` (3 Groessen parallel -> test/out/shots/).
Mobil-Emulation ist 915x412 (Querformat): im Hochformat 412x915 zeigt die App nur "Please rotate your device" (gewollt).
Ergebnis Laeufe: 6 Desktop-Partien (lux, ven_zed, rad_seraphine, unl_jhin, sfd_draven) und 4 Mobil-Partien (ven_akali, unl_vi, rad_orianna, lux) beendeten alle mit Game-over, 0 pageerror, 0 console.error. Die KI gewann jede Partie (Bot spielt zufaellig, Ende meist Runde 11-13).

## Bugs

1. KRITISCH Setup-Softlock: Gewinnt die KI den Wuerfelwurf (~50 % der Spiele), werden die Wuerfel nie fertig (S.st.diceDone=false, Werte bleiben "?"), die Battlefield-Auswahl wird nie gerendert, Spiel haengt dauerhaft in "Game start" (Entscheidung `option/battlefield` fuer Spieler offen, nur versteckte .dbtn-Buttons). Zustand: S.view.setup.stage='bf', winner=1. Screenshot: test/out/bot/d3-unl_jhin_virtuoso-FAIL.png, test/out/bot/d3-unl_jhin_virtuoso-softlock.png, test/out/bot-m/m1-ven_akali_rogue_assassin-softlock.png. (Bot/Lib umgehen das per DOM-Klick auf .dbtn, mit --unstick bzw. automatisch in shots-lib; ohne --unstick FAIL.) Ursache vermutlich startDice()-frame/diceDone in ui.js ~2386-2410 bei schnellem Wechsel first->bf.
2. Chain-Panel zeigt den Text "null" rechts unter der Kopfzeile "Chain - you can respond" (Desktop 1440). Screenshot: test/out/shots/1440x900-11-chain-2plus.png.
3. Widerspruch im Chain-UI: Kopf "Chain - you can respond 2" aber Toast "You cannot respond." gleichzeitig. Screenshot: test/out/shots/1440x900-11-chain-2plus.png.
4. Chain-Panel ueberdeckt die Battlefield-Karte rechts ("Heisho, She..." abgeschnitten) und der Erklaertext "Last in, first out..." ragt ueber das Brett. Screenshot: test/out/shots/1440x900-11-chain-2plus.png.
5. Mobil (915x412): Toast "Turn ended" ueberlappt die Gegner-Runen/Base oben links; Banner "Your turn - Main Phase" ueberlappt die Gegner-Base-Karte (Vanguard Captain). Screenshot: test/out/shots/mobile915x412-08-crowded-board-14.png.
6. 1920x1080: Hilfetext ("... your hand into your base or onto a battlefield.") wird links vom aufgeklappten Handkarten-Peek abgeschnitten. Screenshot: test/out/shots/1920x1080-08-crowded-board-14.png.
7. Mobil: Dialog "Assign combat damage" ist hoeher als der Bildschirm (412 px), vierte Zeile und vermutlich der Confirm-Button liegen unterhalb des sichtbaren Bereichs; Bot blieb 160 Schritte haengen ("Open assignment"-Button dahinter wurde statt Confirm getroffen). Bitte pruefen, ob der Modal-Inhalt scrollbar bzw. Confirm sticky ist. Screenshot: test/out/bot-m/m1-ven_akali_rogue_assassin-FAIL.png.
8. Mobil: Hand-Drag auf ein Battlefield/Base wird oft ohne Wirkung verworfen (Bot: ~50 % "m-drag-play-noop", auch ohne erkennbare Fehlermeldung/Toast); Tippen auf eine Handkarte zeigt nur die Vorschau, ohne Hinweis wie man spielt. Kein Screenshot (Log: test/out/bot-m, acts-Zeilen).
9. Desktop: Klick auf eine spielbare Handkarte startet Ziel-Modus (Pfeil am Cursor); in ~50 % der Faelle fuehrt Klick auf legales Ziel/Basis trotzdem zu keiner Aenderung (click-play-noop/drag-play-noop im Bot-Log, ggf. Bot-Zielwahl ungenau, nicht verifiziert).
10. Sporadisch beim Mobil-Tour-Lauf: Seite verlor `window.RB` mitten im Spiel (evaluate: "Cannot read properties of undefined (reading 'UI')"), einmalig, nicht reproduziert (vermutlich Seiten-Reload/Navigation). Kein Screenshot.

## Regel-Auffaelligkeiten
- Die KI gewinnt jede Partie gegen den Zufallsbot schon um Runde ~11 mit 8-9 Punkten; Late-Game/"crowded board" wird nur mit sehr passivem Spiel erreicht. Tour-Screenshots "crowded-board*" zeigen daher nur 10-14 Karten (inkl. Runen).
- Keine Regelfehler im Log bemerkt (nicht gezielt geprueft).
