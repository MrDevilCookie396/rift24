- [ogn-069 Last Stand] high: text says "Give it [Temporary]" (kill it at the start of its controller's Beginning Phase), but the code adds Temporary inside a mod with until:'endOfTurn'. Engine removes non-permanent mods at end of turn (engine.js:2177), so the unit never gets killed (cards.calm.js:116-117)
- [ogn-029 Falling Star] med: data text is "Deal 3 to a unit." (one hit, cards.data.js:60), code deals 3 twice with two target slots, and its comment says the real text repeats the effect (cards.fury.js:76-77). Text and implementation disagree
- [ogn-248 Icathian Rain, Kai'Sa] med: data text is "Deal 2 to a unit." with no repeat (cards.data.js:498), code deals 2 six times (cards.final.js:12-20). sig.js:3 already marks the text as doubtful
- [ogn-291 The Candlelit Sanctum] med: card text in data is a placeholder note ("Exact remainder of text not retrieved: summarizer paraphrased it..."), not real card text (cards.data.js:580, copied by cards.core.js:66). The recycle/reorder implementation rests on that paraphrase
- [ogn-105 Singularity] low: "Deal 6 to each of up to two units" uses unitAny(2), which forces min 1, so zero targets is not allowed (cards.ogs.js:173-175)
- [ogs-011-024 Flash] low: "Move up to 2 friendly units to base" uses targets min 1, so zero targets is not allowed (cards.ogs.js:53-55)
- [ogn-027 Darius, Trifarian] low: "ready me" sets card.exhausted = false directly instead of readyCard, so ready triggers (e.g. Pirate's Haven ogn-143) do not fire (cards.fury.js:73)
- [ogn-132 First Mate] low: "ready another unit" sets u.exhausted = false directly instead of readyCard, so ready triggers do not fire (cards.ogs.js:115-117)
- [ogn-071 Party Favors] low: choice labels 'Karten' / 'Runen' are German in an English UI (cards.calm.js:124)
- [ogn-175 Shipyard Skulker] low: data text is empty and the code implements no ability (cards.final.js:10, cards.data.js:352). Confirm the card really has no text
- [ogn-219 Vanguard Sergeant] low: data text is empty, implemented as "Keine Fähigkeit" (cards.ogs.js:124). Confirm the card really has no text
- [ogn-088 Mega-Mech] low: data text is empty, implemented as "Keine Fähigkeit" (cards.ogs.js:176). Confirm the card really has no text
- [ogn-049 Playful Phantom] low: data text is empty, implemented as "Keine Fähigkeit" (cards.ogs.js:219). Confirm the card really has no text
- [ogn-142 Mountain Drake] low: data text is empty, implemented as "Keine Fähigkeit" (cards.ogs.js:238). Confirm the card really has no text

Checked: 312 card implementations (cards.ogs.js 59 incl. 4 legends; cards.fury/calm/mind/body/chaos/order/sig/final 217; cards.core.js 24 battlefields and 12 legends). Stat values in cards.ogs.js were compared with the data rows only where a data row exists.
