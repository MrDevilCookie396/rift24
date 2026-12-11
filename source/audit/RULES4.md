# RULES4 – Domains, import errors, reveal/look visibility, optional effects

Test: `node test/rules.rules4.test.js [aiGames=12]` (10 tests; passes with 150 AI games). Also green: rules.test, rules3, playpaths, selfscope, rules.consistency (150 games), rules.fuzz, `node build.js`.

## 1. Domain data
- Sources: riftbound.gg (Bilgewater Tracker = Fury), shonentcg.com (Tracker = Fury, The Good Stuff = Chaos). The user's "Bilgewater Trucker" is the typo for Bilgewater Tracker. The wrong "orange" was Body in our data.
- Root cause: src/cards.data.rad.js had 30 wrong or empty domains in RAD-001..138 (11 were empty, so their power cost had no domain). Only RAD was affected. OGN, SFD, UNL and VEN are clean.
- Cross-check: every set is numbered in domain blocks (RAD: 23 cards per domain in the order Fury, Calm, Mind, Body, Chaos, Order, then dual-domain pairs 139-156). All 30 outliers were set to their block's domain. Fixed: rad-001/003/004/006/009/012/016/017/022 (Fury), 024/026/041 (Calm), 047/049/059/062/067 (Mind), 071/073/081 (Body), 093/102/104/106/108/111 (Chaos), 121/123/124/134 (Order).
- Only Tracker, Good Stuff and Dreamroot were checked against an online source. The other 27 follow the block rule, which fits all ~100 correct RAD cards and the other four sets. Spot checks for Supernova and Burn Away were blocked by the fetch allowlist.
- Card text carries no domain-specific symbols (only generic [A]/[C]/[S]/[E]/[T]), so text-vs-symbol checks are not possible. Block order plus Signature/Champion vs Legend domains replaced them (no mismatch).
- The meta-deck SUBST list in cards.zdecks.meta.js only substitutes when data disagrees, so it is now inactive. No meta deck carries a substitution note any more (test).
- Import errors (cards.js): `Bilgewater Tracker is Body, deck identity is Fury/Chaos (Legend name).` Rune mismatches use the same format. Unknown cards get a suggestion: `Unknown card: "Bilgewater Trucker" - did you mean "Bilgewater Tracker"?`.
- Tests: RAD blocks, contiguity of all sets, no power-cost card without a domain (Neeko rad-167 excepted), message format.

## 2. Reveal
- Trifarian Captain, Command: Attack, Fate Weaver, Double Trouble, Ivern, Rift Herald and Ornn only wrote a log line when taking the revealed card. They now call announceReveal (public 'reveal' event plus log). The duplicate "reveals X" log lines were replaced.
- Show Off ("reveal a card from hand") was not announced at all. engine.js now announces a reveal for shown cards from hand, hidden or champion zone.
- Hand reveals (revealHand) and the revealTop cards already emitted reveal events.

## 3. Look leaks
- The Candlelit Sanctum used revealTop for "look at", which made the 2 cards public. It now uses lookTop (private 'look' event; the opponent only sees the count). Ornn (revealTop for look), Encore (revealTop) and Lightning Rush (no look announcement) were fixed the same way.
- Test: AI games scan viewFor(each player). Hidden-card ids of the opponent (hand, deck, runes, facedown) must never appear with defId/name outside 'reveal' events, and 'look' events must not carry card ids for the opponent. The scan found the Show Off chain data (`ev.show`, `showed`), which is public now that a reveal event exists, so the scan skips it. It also met legitimate Sabotage/Bone Skewer decisions after a hand reveal, which the scan allows.
- Remaining knowledge: log lines "X looks at ..." carry publicText for the opponent (count only).

## 4. "May" effects
- Candlelit Sanctum now asks Yes/No ("recycle one or both?"), then the card choice (min 1), then the order. Before, it was a skip-able card choice (min 0) that the UI could not present as an optional effect.
- Scan: every card text with "may" must use askMay/askOption/askCards/min:0 targets/modes/replay/replaceDeath. Exempt: additional costs, "may play ... from trash/banished", and Teemo's hide cost, which are player-initiated legal-action variants. Result: no card forces an optional effect. The only direct failure was Candlelit Sanctum.
- UI note: askMay decisions are kind 'option' with options ['Yes','No'] and `cards` for the looked cards.
