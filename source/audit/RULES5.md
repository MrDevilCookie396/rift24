# RULES5 - Guardian Angel, Equip timing, play-time choices, "can't be chosen"

Test: `node test/rules.rules5.test.js` (42 tests). Also green: rules.test, rules3, rules4, playpaths, selfscope, rules.consistency, rules.fuzz, `node build.js`.

## 1. Guardian Angel (sfd-051)
- Card text (riftbound.gg): "[Equip] [C] ... +1 might. If I would die, kill Guardian Angel instead. Heal me, exhaust me, and recall me." Ruling (riftjudge #9026): with two Guardian Angels only one is killed (replacement; the unit does not die so the second never triggers).
- Root cause: the card was a pure data card (only +1 might), no replacement existed. Attached gear is not in `sourceCards` (its text is inactive), so the usual `replaceDeath` hook could not fire either. New hook `def.equipReplaceDeath(state, gear, unit)` evaluated in `killUnit` for the unit's equipment.
- Sweep: Guardian Angel, Highlander mod, Zhonya and banish-on-death are tested on 7 kill paths (direct kill, spell/ability/combat damage, damageKill, might<=damage after might loss, kill effect).

## 2. Equip timing
- Rule 145.2 (hyperlinked core rules): unit/gear activated abilities may be used in the controller's Main Phase in an Open State, not during a Showdown; Action/Reaction are the exceptions (159.2). The glossary calls it "the Equip ability's usual timing"; Quick-Draw only gives the gear Reaction speed when *played* (attach on play), it does not speed up Equip.
- Root cause: `deriveTimings` gave every Equip ability `timing: 'action'` (usable in showdown focus). Now Equip is `main` unless the Equip line itself says [Action]/[Reaction]. Empower unchanged.
- Sweep: no non-mana activated ability may have Action/Reaction timing without that keyword in its text; `main` abilities are illegal in showdown/chain/opponent turn.

## 3. Choices at play time (rule 191.2: the controller chooses targets, modes and pays costs when playing)
- Charm moved the unit's destination at resolution, so the opponent could not see it before responding. New generic "option spec" in targets (see docs/AGENTS.md). Chain items expose `dest`, `destName`, `mode`, `choiceText`.
- Migrated (destination/battlefield/second target now chosen when played): Charm, Ride the Wind, Yasuo (legend), Dragon's Rage, Showstopper, Skyward Strike, Blast Cone, Tricksy Tentacles, Twilight Step, Shuriken Flip, Shadow Dash, Temptation, Relentless Pursuit, Imposing Challenger, Satchel Charge, Siren's Song, Void Assault, Cataclysm, Moonfall (+ its second target), Emperor's Divide, Bard, Call to Battle, Stare Down, Bone Skewer, Maduli, Rally for War, Demon Shade, Scorched Earth, For Demacia!, Command: Attack, Bedeviling Stranger, bomb cards (Amateur Demolitionist, Explosimian, Ziggs x3, Hexplosive Minefield).
- Left at resolution on purpose (information appears during resolution): Remember the Fallen, Rek'Sai (both), Undying Loyalty, Wild Claw, Thrill of the Hunt, Here to Help, Altar of Memories, Recruit the Vanguard / Vanguard Armory. Also kept: "Then choose another enemy unit there" (Dragon's Rage), opponent-made choices (Call to Battle, Party Favors), "may" effects chosen after a result. The sweep test fails for any new destination/battlefield `askBf/askOption` outside this list.

## 4. "Can't be chosen" (Twilight Shroud vs Bedeviling Stranger)
- Twilight Shroud text: gives +1 might; "can't be chosen by enemy spells and abilities this turn". Root cause: `filterChoosable` was applied to play-time targets only; `askCards` (choices during resolution, e.g. Stranger's "return an enemy unit there") did not filter. Now `askCards` removes board units/gear that the effect's controller may not choose. Effects without a choice (each/all/random) do not use askCards and are unaffected.
- Side effect fixed: Scorched Earth looped endlessly when every candidate was unchoosable (repeat with no decision); it now ends.
- Sweeps: all spell defs with targets (play-time candidates exclude shrouded enemy units), and AI games with every board object shrouded (no targets decision offers a shrouded enemy object).
