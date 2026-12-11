# Probe audit: set rad

- [rad-043] med: text says "Spend my Buff: Stun an enemy unit." and "Spend my Buff: Ready me." are once-per-turn options that need a buff on Riven / observed with Riven unbuffed, the Stun option was offered and accepted, nothing happened (no buff spent, no stun), and the once-per-turn slot was consumed; options 1 and 2 are offered whether or not Riven has a buff (src/cards.rad.calm.js ~line 91-102, rivenFree checks only turn flags) (Riven probe, "move -> bf0" alt choice)

Checked: 164 of 167 (skipped unplayable hush, sirens_song, neeko_blending_in). Flagged: 1. Not exercised: 21.
