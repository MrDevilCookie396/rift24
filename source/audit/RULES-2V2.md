# Riftbound 2 vs 2 ("Magma Chamber"): rules as implemented

Researched 2026-12. Core Rules text was read through a page summariser, not verbatim: rule numbers are reliable
pointers, wording below is paraphrased. Re-check the PDF before arguing about an edge case.

## Sources
- [CR] Core Rules, last updated 2026-10-09: https://cmsassets.rgpub.io/sanity/files/dsfx7636/news_live/5c7946f7c3b8c6e0faff85ab6dadc6d2e721ea94.pdf (via https://playriftbound.com/en-us/rules-hub/)
- [TR] Tournament Rules: https://cmsassets.rgpub.io/sanity/files/dsfx7636/news_live/861752822d217edf37d9febaeaf77a7d924c1bb6.pdf (also https://riftbound.gg/tournament-rules/)
- [BAN] https://playriftbound.com/en-us/news/announcements/july-ban-list-updates/
- [PN] https://playriftbound.com/en-us/news/rules-and-releases/riftbound-core-rules-patch-notes/
- Secondary (cross-check only): https://riftwatcher.com/rules/2v2-magma-chamber/ , https://riftlens.pages.dev/rules/2v2-magma-chamber/ , https://www.magmachamberriftbound.com/rules

## Setup and decks
- 4 players, 2 teams, Victory Score 11, best of 1; teammates win, lose and concede together. [CR 491, 491.6, 651.4]
- 3 battlefields: each player brings 3; each non-first player keeps one at random, the first player removes all of theirs. [CR 491.5.a/b]
- Turn order alternates teams (A1, B1, A2, B2). [CR 491.5.c, TR 603.7]
- A random method picks the team that chooses where the turn order starts. [TR 603.7]
- Draw 4, mulligan in turn order (set aside up to 2, draw, recycle). [CR 116, 117]
- First player skips their first Draw Phase; the last player channels 1 extra rune in their first Channel Phase. [CR 491.7]
- Teammates may not share a Champion Legend or a battlefield. [CR 491.8.h/i]
- Banned: the Standard ban list plus Master Yi, Wuju Bladesman (2v2 only). [BAN]

## Play
- Priority and showdown Focus pass in turn order; everyone passing in sequence resolves / ends. All players may act in chains and showdowns ("Relevant Players" and showdown invites were removed). [CR 338-347, PN]
- On a turn player's turn the teammate may play spells / activate abilities when invited with the turn player's priority, including spells without Action/Reaction. [CR 316.5.b.1, 491.8.a]
- Simultaneous triggers: turn player first, then turn order. [CR 383.3.d.1]
- Hands are private but may be shown to anyone; teammates may talk at any time. [CR 491.8.f, TR 501.5, 502.12, 507]

## Teams, control, battlefields, combat
- "Friendly" includes the teammate's objects. [CR 491.8.e, 740.1.a]
- Control is not shared: you can't Hide at, or Standard Move units of, your teammate. [CR 491.8.c]
- Units can't move to a battlefield the teammate occupies, nor into a staged/ongoing combat they are not part of; a required move goes to base instead. [CR 449.2.a-c]
- Combat is always between exactly two players; choices that would create multiplayer combat are invalid; units played into another's combat go to base. [CR 464, 464.2, 464.3]

## Scoring
- Points are shared; anything checking a player's points checks the team. [CR 491.8.d]
- A battlefield is scored at most once per team per turn; one the teammate controls at your Scoring Step can't be scored by you that turn. [CR 315.2.b.3, 491.8.b]
- Final point by Conquer: you must have scored every other battlefield this turn, except those your ally occupied at that turn's Scoring Step (only on your own team's turns). [CR 491.8.g, g.1]
- Burn Out: choose an opponent; their team gains 1 point. [CR 432]
- XP is not shared. [CR 732]
- Cards saying "choose an opponent" pick one of the two; "each player / each opponent" covers all of them.

## Not clear from the sources (choice made in the engine)
1. Paying "kill / exhaust / return a friendly ..." costs with a teammate's object: no rule found forbidding it; allowed (literal reading of 740.1.a).
2. Does one invitation cover one spell or several? Implemented: it lasts until something goes on the chain or the teammate passes; after a pass it is not offered again until something goes on the chain.
3. "Same Champion Legend": compared by card name.
4. Seating variants: only the alternating A1, B1, A2, B2 order is implemented.
5. "Choose an opponent": asked when the effect resolves.
6. "When one or more friendly units die": fires once per owner, so units of both teammates dying together may trigger it twice.
7. Card destinations that would cause multiplayer combat are not removed from option lists; the unit goes to base.
8. Priority after adding to the chain passes to the next player first (same simplification as the 1v1 engine).
9. Match time limits and draws (TR 602/605, 60 minutes recommended for Swiss) are not implemented.
