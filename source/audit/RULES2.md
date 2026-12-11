# RULES2 - Spielwege-Audit
- Rek'Sai (legend, top of deck): playCardEffect only asked for Accelerate when it was GRANTED (Breacher) and not printed on the card; a card with native [Accelerate] never got the choice. Fix: ask for printed or granted Accelerate on every effect play (engine.js playCardEffect). Note: Accelerate does not stack, a second Rek'Sai adds no second accelerate.
- Effect plays (deck/trash/banished/"play a copy") never offered optional additional costs / [Repeat]: playCheck hard-coded extra:false. Fix: playCheck honors o.extra, playCardEffect asks "pay additional cost?".
- "Ignore its Energy/Power cost" also zeroed Accelerate/extra costs. Fix: costOf ignores only base cost; Accelerate [1][A] and extra stay payable.
- Hidden plays offered neither Accelerate (printed/granted) nor extra costs. Fix: costOf hidden branch adds them, playOptions allows variants from Hidden.
- Sweep (test/rules.consistency.js, 150 AI-vs-AI games, seed 7000+): no further engine bugs (accelerate variants, computed cost vs deducted, ready on accelerate, chain metadata, "When I" scoping all clean). Harness false positives fixed (log parsing, target-dependent costs).
- Tests: test/rules.playpaths.test.js (hand, champion zone, hidden, banished, deck via Rek'Sai, trash via The Harrowing, Repeat via effect).
