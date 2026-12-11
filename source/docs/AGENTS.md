# Riftbound Arena v12 – Regeln für alle Agenten

Projekt: /home/claude/rb12. Fan-Client für das Kartenspiel Riftbound (eine HTML-Datei). UI-Sprache: Englisch (Kartentexte englisch).
- Quellcode: src/ (aus v12 extrahiert). Build: `node build.js` → dist/riftbound.html. Ladereihenfolge der JS-Dateien: src/ORDER.txt (neue JS-Datei dort eintragen). Jede src/*.css außer style.css wird automatisch angehängt.
- Engine in Node laden: `const RB = require('./test/load')` (lädt alles außer UI). API: RB.Engine.createGame/applyAction/legalActions/viewFor/clone/cardInfo/explainCard…, RB.Cards.defs (1103 Karten), RB.Cards.decks.
- Browser-Tests: Playwright `require('/opt/npm-tools/node_modules/playwright')`, chromium mit executablePath '/usr/bin/google-chrome', args ['--no-sandbox']. Seite: 'file://' + abs. Pfad zu dist/riftbound.html + '#tempo=schnell'. Kein Internet (Kartenbilder laden nicht → Ersatzkarten; "Failed to load resource" ignorieren), keine Installationen.
- Spielstart im UI hat jetzt einen Schritt "Choose your battlefield" vor dem Mulligan.

## Token sparen (Pflicht)
- Große Dateien NIE komplett lesen (engine.js 294 KB, ui.js 396 KB, style.css 222 KB, scenes.js 172 KB). Mit grep -n Stellen finden, nur Ausschnitte lesen (Read mit offset/limit).
- Zielgenaue Edits, keine Umformatierung fremden Codes.
- Screenshots: höchstens ~8 ansehen. Tests je einmal laufen lassen (zweimal nur bei Flakiness).
- Abschlussbericht: höchstens die verlangte Zeilenzahl.

## Dateibesitz (nur eigene Dateien ändern)
- Regeln-Agent: src/engine.js, src/cards*.js (außer cards.zdecks*), test/rules*.js.
- Optik-Agent: src/style.css, src/scenes.js, src/board.css (neu), test/shots*.js.
- Ketten-Agent: Ketten-/Ereignis-Darstellung in src/ui.js (nur diese Funktionen), src/chain.css (neu).
- QA-Agent: test/bot*.js, test/qa*.js, audit/QA.md (liest alles, ändert keinen src-Code).
- Audit-Agenten (Haiku): nur audit/<set>.md schreiben.

## Vertrag Engine → UI für Kettenelemente (Ketten-Agent liest defensiv, Regeln-Agent liefert)
Jedes Element in state.chain / view.chain darf zusätzlich tragen:
- `trigger`: Art des Auslösers, z. B. 'play', 'attack', 'defend', 'move', 'conquer', 'hold', 'deathknell', 'spell', 'ability', 'legend', 'battlefield', 'replacement'
- `why`: kurzer englischer Satz, warum es ausgelöst hat, z. B. "Vi, Peacekeeper attacked at Void Gate"
- `extra`: falls zusätzlich ausgelöst/kopiert, Begründung, z. B. "Additional trigger from Karthus, Eternal"
- `sourceId`, `sourceDefId` (Karte, von der der Effekt stammt), `targets` wie bisher.

## Vertrag Engine → UI (RULES3)
- `hide` ({type:'hide', cardId, bf}) ist auch fuer die Champion-Karte direkt aus der Champion Zone legal (Regel 811.1.b: "hide a card only from your hand or champion zone"); Kosten/Timing wie aus der Hand. Verliehenes [Hidden] (Mods) zaehlt ebenfalls.
- Schluesselwoerter sind ueberall "effektiv" (kwValue: aufgedruckt + Mods + grants + Equipment `gives` + Empowered). Equipment kann via `def.gives: ['Ganking', ...]` Schluesselwoerter verleihen (Boots of Swiftness: Ganking). Lint-Test in test/rules.rules3.test.js verbietet gedruckte Keyword-Reads in engine.js.
- Trigger-Reihenfolge: Jedes Trigger-Kettenelement traegt `grp` (Gruppen-Id gleichzeitig ausgeloester Trigger), nach Aufloesungsbeginn `grpLocked`. Standardreihenfolge unveraendert (aktiver Spieler zuerst, spaeter platziert = weiter oben = loest zuerst auf).
  - `view.reorderable = {player, ids:[chainItemIds]} | null`: ids der umsortierbaren Trigger von `player` in Aufloesungsreihenfolge (oberstes zuerst). Bevorzugt die eigene Gruppe von `me`, sonst die des Gegners (UI: nur bei player === me bedienbar).
  - Aktion `{type:'reorder', order:[ids]}`: `order` = alle ids der eigenen Gruppe in gewuenschter Aufloesungsreihenfolge (oberstes zuerst). In `legalActions(p)` steht eine Vorlage (aktuelle Reihenfolge umgekehrt). Auch ohne Prioritaet erlaubt (Gruppenbesitzer, kein Undo-Eintrag); mit Prioritaet wie jede Aktion undo-faehig. Nicht mehr moeglich, sobald das erste Element der Gruppe aufloest, etwas anderes auf der Kette liegt oder fuer die Gruppe des Gegners. Gruppe < 2 Elemente: nicht verfuegbar. Fenster entsteht nur, wenn jemand eine Entscheidung hat (z. B. confirmAlways).
  - KI (`src/ai.js`, NOT_RUNE-Filter) ignoriert `reorder` immer.

## Vertrag Engine -> UI (RULES5: Entscheidungen beim Spielen, Regel 191.2)
- Alle Wahlen eines Zaubers/einer Faehigkeit/eines Triggers (Ziele, Zielorte, Modi, Mengen) werden beim SPIELEN getroffen (auf die Kette gelegt), nicht bei der Aufloesung - ausser der Text macht sie von Aufloesungs-Informationen abhaengig (aufgedeckte Karte, "dann waehle ..." nach einer Bewegung).
- Option-Specs (`targets: [{ key:'_dest'|'_dest2'|'_bf', option:true, cand(c)->[Werte], label(v,c), describe(c,v,label) }]`, Helfer `H.pickDest(unitKey, destsFn)`, `H.pickBf({cands})`, `H.unitWithDest`, `H.chosenBf`): die Engine fragt per Entscheidung `{kind:'option', key, options:[Labels], values:[Werte], map, forCard, canCancel}`; Antwort `{type:'option', index}` (Index in options). Bei nur einer Moeglichkeit wird automatisch gewaehlt. Wert steht in `choices[key][0]` (`'base'` oder Battlefield-Id), Schluessel mit `_` zaehlen nicht als Ziel-Ids (`targets`).
- Kettenelemente (state.chain / view.chain) tragen zusaetzlich: `dest` (gewaehlter Zielort/Battlefield), `destName` (Anzeigename), `mode` (Text des gewaehlten Modus), `choiceText` (fertiger Satz, z. B. "Move Ahri to Base"), plus `choices` (roh). `targets` enthaelt weiter nur Karten-Ids.
- "Can't be chosen" (Twilight Shroud, Deflect-artige Sperren per `cantBeChosen`) gilt fuer Zielwahlen beim Spielen UND fuer Wahlen bei der Aufloesung (`askCards`); Effekte ohne Wahl (each/all/random) sind nicht betroffen.
- Equip ist eine normale aktivierte Faehigkeit (Regel 145.2): nur im eigenen Zug, Main Phase, leere Kette, kein Showdown - ausser der Kartentext nennt [Action]/[Reaction] fuer das Equip. Quick-Draw betrifft nur das Spielen des Gears.
- Equipment mit `equipReplaceDeath(state, gear, unit)` (Guardian Angel): "Wuerde die Einheit sterben, toete stattdessen das Gear; heile, erschoepfe, rufe zurueck" - gilt auf jedem Todesweg (killUnit).
