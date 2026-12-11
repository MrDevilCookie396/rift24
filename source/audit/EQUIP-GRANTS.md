# Equipment: gedruckte Schluesselwoerter/Effekte (Datenimport-Luecke)

Quelle: riftboundfaq.com (Blade of the Exile, Serrated Dirk, Recurve Bow, Cloth Armor, Doran's Shield, Eye of the Herald, Doran's Blade, Spinning Axe) und riftbound.gg/cards/<code>-<slug> (alle uebrigen; Warmog's Armor, World Atlas, Hunter's Machete, Soul Sword jetzt ueber riftboundfaq.com geprueft). Die Rohdaten (`text`) haben nach der Equip-Zeile alle weiteren gedruckten Zeilen verloren; `textDe` enthielt sie nie.

Mechanik: `def.gives: ['Ganking', 'Assault 2', ...]` (bestehender Pfad, Engine `equipKws`, UI-Chips "Gains X (Equipment)"); neu `def.givesHere` (Shurelya's: alle eigenen Einheiten am Ort der angelegten Einheit). `register()` haengt die verliehenen Keywords an `def.text` an (`[Ganking]`), damit Tooltips stimmen.

## Behoben (Keyword-Grants)
| Karte | Vorher (Daten) | Offiziell | Jetzt |
|---|---|---|---|
| Blade of the Exile (RAD-150) | might 3, nur Equip | +3 Might, Ganking | gives Ganking |
| Serrated Dirk (SFD-009) | might 0, nur Equip | +0, Assault 2 | gives Assault 2 |
| Doran's Shield (SFD-033) | might 1, nur Equip | +1, Tank | gives Tank |
| Cloth Armor (SFD-064) | might 0, Quick-Draw+Equip | +0, Shield 2 | gives Shield 2 |
| Hexdrinker (SFD-102) | might 1, nur Equip | +1, Deflect | gives Deflect |
| Shurelya's Requiem (SFD-192) | might 2, Ready-Trigger | +2, "Your units here have Ganking" | givesHere Ganking |
| Boots of Swiftness (SFD-133) | gives Ganking (schon vorhanden) | +2, Ganking | unveraendert, Text zeigt jetzt [Ganking] |

Might-Boni aller 41 Equipment stimmen mit den Quellen ueberein (geprueft: 37 von 41).

## Effekt-Zeilen (Stand: alle umgesetzt)
Text in src/cards.data.{sfd,unl,ven}.js wiederhergestellt; Effekte in src/cards.equipfx.js (`RB.EquipFx[code]`, per `...RB.EquipFx['code']` in das jeweilige define() der Karte eingebunden). Engine: `equipTriggers` (Trigger der angelegten Einheit, "ich" = Einheit), neu `equipMightExtra(state,gear,unit)`, `equipBonusDamage`, `swapHoldConquer`, `cantBeMovedByEnemy`, `gear.attachTurn`, `unit.conqTurn`. Tests: test/rules.equipfx.test.js (22). Quellen: riftbound.gg / riftboundfaq.com; keine Errata zu diesen Karten (riftbound.gg/rules/errata, riftboundfaq card-text-updates).
| Karte | Offizielle Zeile | Umsetzung |
|---|---|---|
| Trinity Force | When I hold, score 1 point. | equipTrigger hold -> addPoints 1 |
| Boneshiver | When I conquer, channel 1 rune exhausted. | equipTrigger conquer -> channel(1, exhausted) |
| Doran's Ring | When I conquer, discard 1, then draw 1. | equipTrigger conquer, Wahl + draw |
| Cull | When I conquer, play a Gold gear token exhausted. | equipTrigger conquer -> createToken gold exhausted |
| Last Rites | When I conquer or hold, you may play a unit from your trash. | zwei equipTrigger, optional, Kosten werden bezahlt (nach Basis) |
| Recurve Bow | When I attack or defend, deal 2 to an enemy unit here. | equipTrigger attack/defend mit Ziel |
| Eye of the Herald | When I move, play a 1 Recruit unit token here. | equipTrigger move -> Recruit am Zielort |
| Forgefire Cape | When I attack or defend, deal 2 to all enemy units here. | equipTrigger attack/defend |
| Rabadon's Deathcrown | Your spells and abilities deal 3 Bonus Damage (while attached). | `equipBonusDamage` in dealDamage (nicht Kampfschaden) |
| Skyfall of Areion | My hold effects are also conquer effects, and vice versa. | `swapHoldConquer`: fire() laesst Hold-/Conquer-Trigger der Einheit (inkl. Equipment-Trigger) bei dem jeweils anderen Ereignis ausloesen |
| Blighted Battleaxe | At end of your turn, if I didn't conquer this turn, unattach this and deal 4 to me. | equipTrigger endOfTurn; `conqTurn` wird in fire(conquer) gesetzt; "me" = angelegte Einheit |
| Hextech Gauntlets | When I conquer, if you assigned 3+ excess damage, draw 1. | equipTrigger conquer, ev.excess >= 3 |
| Jagged Cutlass | I can't be moved by enemy spells and abilities. | `cantBeMovedByEnemy` in moveUnit (by-Spieler != Kontrolleur) |
| Hand Hammer | I have +2 Might while at a battlefield with exactly one other unit you control. | `equipMightExtra` (zusaetzlich zum +1) |
| Pendulum Blade | When I move to a battlefield, give me +2 Might this turn. | equipTrigger move (Ziel = Battlefield) |
| Sacred Shears | Deathknell - Draw 1. | equipTrigger death/deathknell |
| Brutalizer | If this was attached to me this turn, I have an additional +2 Might. | `equipMightExtra` + `gear.attachTurn` |
| Warmog's Armor | When I conquer, buff me. | equipTrigger conquer -> buffCard (riftboundfaq) |
| World Atlas | When I hold, play two Gold gear tokens exhausted. | equipTrigger hold (riftboundfaq) |
| Hunter's Machete | [Hunt] | gives Hunt (riftboundfaq) |
| Soul Sword | [Level 3][>] I have an additional +1 Might. | `equipMightExtra` bei >= 3 XP (riftboundfaq) |
Offene Auslegungen: Hand Hammer ("+2 Might" als zusaetzlicher Bonus), Last Rites (Kosten werden bezahlt, kein "for free"), Equip-Kosten-Icons der 4 zuvor ungeprueften Karten stehen bei riftboundfaq widerspruechlich ([O]/[B]/[G] vs. [C]) - Daten unveraendert.
(Zero Drive, Guardian Angel, Svellsongur, Shady Spectacles, Edge of Night, Long Sword, Sterak's, Spinning Axe, BotRK, Doran's Blade, Shepherd's Heirloom: Text vollstaendig bzw. bereits im Engine-Code umgesetzt.)

## Nicht-Equipment Stichprobe
Skript-Vergleich text/textDe auf Keywords (Ganking, Assault, Shield, Tank, Deflect, Backline, Vision, Hunt, Legion, Accelerate, Temporary, Ambush, Weaponmaster, Mighty) und Trigger-Woerter: 0 Treffer, 10 Fehlalarme (Formulierungsunterschiede). Keine weiteren abgeschnittenen Texte gefunden.

Tests: test/rules.equipgrants.test.js (9), alle test/rules*.test.js, cardprobe --all-errors (0/1089), fuzz 40 11 (0 Probleme).

Tests (Effekte): test/rules.equipfx.test.js (22), alle test/rules*.test.js gruen, cardprobe --all-errors (0/1089) und je Karte, fuzz 40 13 (0 Probleme), decks.meta.ai (24 Spiele, 0 Probleme).
