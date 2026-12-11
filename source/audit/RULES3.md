# RULES3
- Hide from the Champion Zone: allowed. Source: riftboundfaq.com rulings/mechanics/hidden, 811.1.b "The normal Hidden permission allows you to hide a card only from your hand or champion zone."; RiftJudge (app.riftjudge.com/questions/10533) cites CR 422.2 (Hide is a discretionary action, own turn, open state, pay the Hidden cost [A]) and FAQ #9031/#6430 (explicitly allowed from the Champion Zone); a card hidden this turn cannot be played the same turn (FAQ #6210). Engine: hideActions iterates hand + championZone; playing later from Hidden is free as Reaction (existing path). No hideBlocked field needed.
- Boots of Swiftness: data text lacked the granted [Ganking] (RiftJudge FAQ about "the Ganking ability granted by Boots of Swiftness"). Fixed with def.gives = ['Ganking'] (sfd-133).
- Printed-keyword reads replaced by effective kwValue: QuickDraw (hasQuickDraw), Reaction/Action timing (timingOk), Accelerate (playOptions, effect plays), Hidden (hideActions), Show-Off "with [Keyword]" matching on board. Lint test guards engine.js.
- Trigger order: see docs/AGENTS.md "Vertrag Engine → UI (RULES3)" (grp, reorderable, reorder action).
- Tests: test/rules.rules3.test.js.
