# Card behaviour audit: set ven (cardprobe)

Method: `node tools/cardprobe.js <defId>` for every card in `--set ven --list`, skipping the six cards in audit/PROBE_ERRORS.md (ol_poro, crumbling_sands, decree_of_focus, decree_of_rage, decree_of_insight, rebuttal). Printed card text compared with the observed Δ and log lines per probe step.

## Flagged

- [ven-138 shen_leader_of_the_kinkou_order] high: text says "When I hold, if there is exactly one other unit you control here, you score 1 point." / observed: the probe holds Star Spring with Shen as the only friendly unit there (Vanguard Sergeant#96 had been moved to base by Star Spring), and the hold trigger still fires ("Ability of Shen ... (I hold (exactly one other friendly unit here): 1 point.)", "Player 2 gains 1 point (Shen) (2/8)"). Likely cause: the `otherFriends` check in src/cards.ven.order.js:10 and the condition at src/cards.ven.order.js:84 count Shen itself (identity `u !== src` not excluding the source). (probe step [9] hold)

- [ven-042 shen_scourge_of_shadows] med: text says "When I hold, if there is exactly one other unit you control here, draw 1." / observed: same setup (Shen alone at Star Spring when held) and an extra card is drawn ("Player 2 draws Traveling Merchant" on top of the normal draw). Same suspected cause: the condition at src/cards.ven.calm.js:53 counts the source. (probe step [9] hold)

- [ven-155 yordle_heart_of_the_tempest] low: text says "When you play a card from anywhere other than your hand, empower me." / observed: the effect correctly empowers Yordle (e.g. from Resonating Strike, Spiderling, Tornado Warrior played from hidden or trash), but the trigger label in the log reads "Ability of Yordle, Heart of the Tempest (You play a card not from your hand: Kennen becomes Empowered.)". The wording names Kennen, not this card. (probe steps [4] and [5] of the hidden-play paths)

## Probe artefacts checked and not flagged

- Platewyrm Egg (ven-075): Empower and Exhaust with [T] were first suspected of running on an exhausted egg. The probe un-exhausts gear before gear-activation paths, so the exhausted Δ is the [T] payment. Not a card bug.
- Renekton, Butcher of the Sands (ven-141): the Add [2] energy goes into a unit-only pool (`pool.unitEnergy`) that the probe snapshot does not show, so the gain is not visible in Δ. Implemented, not verified.
- Ready triggers (Fretful Feline ven-071, Jayce Hammer in Hand ven-088): the probe sets exhausted=false before the hold path, so "when I become ready" is never exercised.

Cards checked 160, flagged 3 (2 high/med, 1 low), not exercised about 70 (counted by hand from the probe output; conditions unmet, or effects that only run on Empowered, ready, death or extra-cost paths).
