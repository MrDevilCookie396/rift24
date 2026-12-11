# Audit UNL (Unleashed) – Kartenimplementierungen

- [unl-209 Dusk Rose Lab] MED: Text "At the start of your Beginning Phase" (Controller des Battlefields). Code feuert bei jeder Beginning Phase beider Spieler und gibt die Wahl dem aktiven Spieler, nicht dem Controller. Ursache: Battlefield-Trigger erhalten ctrl = ev.player, daher prüft `who:'you'` nichts (src/cards.unl.bf.js:34; src/engine.js:644, 667). Fix z. B.: Bedingung `c.E.getBf(c.state, c.src.zone).controller === c.ev.player`.
- [unl-199 LeBlanc, Deceiver] MED: Text "copy of another unit there". Kandidaten für die Kopie enthalten LeBlanc selbst (src/cards.unl.sig.js:149); die Bedingung zählt sie als "Einheit dort" mit (sig.js:145), der Trigger feuert also auch, wenn nur LeBlanc dort steht.
- [unl-155 Heroic Charge] MED: Text "Give a friendly unit +1 [S] this turn and [Stun] an enemy unit at its location" erlaubt jede eigene Einheit; Stun ist nur möglich, wenn dort ein Gegner steht. Code beschränkt das Ziel auf Einheiten an einem Battlefield mit gegnerischer Einheit am selben Ort (src/cards.unl.order.js:23-27), die Karte ist sonst nicht spielbar.
- [unl-055 Vex, Mocking] LOW: Bestätigungsprompt nennt "Stealthy Pursuer", das ist kein Kartentext dieser Karte (src/cards.unl.calm.js:98). Gleicher Fehler bei [unl-198 Moonfall] (src/cards.unl.sig.js:72).
- [unl-204 Keeper's Verdict] LOW: Auswahloptionen "Oben"/"Unten" sind deutsch, die UI ist englisch (src/cards.unl.sig.js:98). Gleich bei [unl-214 Ripper's Bay] "Ja"/"No" (src/cards.unl.bf.js:54).
- [unl-174 Shard of Undoing] LOW: Log-Text "forces the opponent to move" bei einem Kill (src/cards.unl.rest.js:176).

NOTE (kein Kartenfehler gefunden, [unl-176 Vi, Peacekeeper]): Trigger ist `on:'attack'` mit Ziel "gegnerische Einheit hier" (src/cards.unl.order.js:84-86). Die Engine sendet 'attack' an eine per Ambush eingetretene Einheit nur, wenn sie auf der Angreiferseite des laufenden Showdowns eintritt (src/engine.js:2669-2676). Tritt Vi als Verteidiger ein, kommt 'defend' und kein Stun ist korrekt. Der gemeldete Fall braucht daher einen Repro mit Seitenangabe, bevor man die Karte selbst ändert.

Kein Platzhaltertext gefunden (keine "not retrieved", "summarizer", "[OLD TEXT]" oder abgeschnittenen Sätze). Equipment-Boni stehen im Datenfeld `might`, daher kein Fehler.

Geprüfte Karten: 223 (alle unl-Einträge, inkl. 4 Tokens und unl-181/unl-182 aus cards.final.js)
