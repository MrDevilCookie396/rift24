- [sfd-152 eminent_benefactor] high: text "When I hold, play two Gold gear tokens exhausted." The trigger is `on: 'hold'` with no `who`, so the engine default ('you') fires it on every hold you make, not only at the battlefield this unit is at; two Golds are played for holds elsewhere (src/cards.sfd.order.js:19; default at src/engine.js:659, SELF_EVENTS at src/engine.js:630).
- [sfd-027 dunebreaker] high: text "When I hold, draw 2." The trigger has no `who: 'self'`, so it fires on every hold you make and draws 2 even when Dunebreaker is not at that battlefield (src/cards.sfd.fury.js:125).
- [sfd-026 rumble_hotheaded] high: text "When I conquer, ..." The trigger has no `who: 'self'`, so it fires on any conquest you make and offers the recycle/play-Mech prompt for other battlefields (src/cards.sfd.fury.js:113).
- [sfd-090 the_zero_drive] med: the implementation adds an "equipped unit has Deathknell - banish me" effect (equipTriggers) that is absent from the official text in the card data. Either the stored text is truncated or the rule is invented; verify (src/cards.final.js:24-30).
- [sfd-003 blood_rush] low: text "Give a unit [Assault 2]." has no duration, but the code limits the grant to end of turn (src/cards.sfd.core.js:30).
- [sfd-217 seat_of_power] low: text "draw 1 for each other battlefield you or allies control.." counts only battlefields you control (src/cards.sfd.bf.js:56-57). The stored text also has a doubled period.
- [sfd-201 renata_glasc_chem_baroness] low: text "When you or an ally hold" but the trigger is `who: 'you'` only (src/cards.sfd.sig.js:148).
- [sfd-014 minotaur_reckoner, sfd-018 void_hatchling, sfd-029 rek_sai_breacher] low: the header at src/cards.sfd.fury.js:4 says these are not implemented, but the engine honours them (src/engine.js:204, 1439, 2403). Stale comment only.

Checked 222 sfd-coded definitions (all nine src/cards.sfd.*.js files plus the sfd entries in src/cards.final.js). Equip costs and Might bonuses matched the card data.
