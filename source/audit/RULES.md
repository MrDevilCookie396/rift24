# Rules agent: Verdicts (Phase 1 + audit findings)

## Phase 1 (user bugs)
- Vi, Peacekeeper (unl-176): ROOT CAUSE: a unit entering a running combat via Ambush/Reaction only got `attacking`/`defending` set; no `attack`/`defend` event fired, so "When I attack" never triggered. Fixed generically (engine.js: play path fires attack/defend after the play events; joinAttack/joinDefense/beginAttackAt/stageContest fire them too). Defender side: only defend triggers. Tests in test/rules.test.js.
- Akali, Deadly Weapon (ven-021): NOT reproducible in the engine (Empowered +1 Might and 2 damage on move work for base->bf, bf->base, played-from-hand, real Empower activation). Added regression tests + a generic test that every static "[Empowered][>] I have +N [S]/[Keyword]" bonus applies (all pass; 0 unparsed). Other [Empowered] statics (Aurok General, Ambessa the Wolf, Applied Researchers) are implemented via mightMod/preventDamage/costAura and use isEmpowered.
- Karthus / chain metadata: every chain item now has trigger, why, sourceId, sourceDefId (+extra on additional triggers: Karthus, Red Brambleback/Blue Sentinel-style extraConquer/extraHold, equipment text copies). The old boolean spell field `extra` was renamed `paidExtra` (UI reads `extra` as string). Trigger log lines include the why. viewFor passes everything through (state is JSON-clone based; why never names hidden cards).
- Card data junk: only The Candlelit Sanctum (ogn-291) had a research note; cleaned to "You may recycle one or both, then put the rest back in any order." (wording reconstructed, confidence still low). Also stray "disa" in Rousing Display. Empty texts (ogn-175, 219, 088, 049, 142) are vanilla units, left as is (unverifiable offline).

## Self-scope sweep (coordinator request)
- 10 unit cards had "When I conquer/hold" triggers without who:'self' (fired on any battlefield): evelynn_in_control, explosimian, jarvan_iv_martial_paragon, rumble_hotheaded, dunebreaker, eminent_benefactor, noxian_demolitionist, shen_scourge_of_shadows, nasus_ascended, shen_leader_of_the_kinkou_order. Fixed in the engine (units whose text says "When I conquer/hold" are self-scoped). attack/defend/move/play were already self by default. Battlefield cards: no missing "here" scoping found. test/rules.selfscope.test.js checks 110 "When I ..." triggers.

## Audit findings (code - verdict)
- ogn-069 Last Stand - fixed (Temporary now permanent mod; only the double-Might ends at end of turn)
- ogn-029 Falling Star, ogn-248 Icathian Rain - false positive / needs source check (data text truncated; implementation follows the real repeat text per comments)
- ogn-291 Candlelit Sanctum - fixed
- ogn-105 Singularity, ogs-011-024 Flash (min 1 targets), ogn-027 Darius / ogn-132 First Mate (direct ready), ogn-071 German labels, vanilla confirmations - low, open
- rad-094, rad-109, rad-091 - fixed (self-scope)
- rad-133 Jarvan Royal Heir joinAttack - false positive (a unit moved into combat joins the attackers by rule)
- rad-127 stray "disa" - fixed; rad-043, rad-045 - low, open
- sfd-152, sfd-027, sfd-026 - fixed (self-scope)
- sfd-090 Zero Drive - false positive (stored text is the second ability only, banish-with-unit is the implemented rest)
- sfd-003, sfd-217, sfd-201, stale comment - low, open
- unl-209 Dusk Rose Lab - fixed (only for the controller); unl-199 LeBlanc - fixed (cannot copy itself)
- unl-155 Heroic Charge - false positive (both targets required, as for all two-target spells)
- unl-055/198/204/214/174 - low, open
- ven-138, ven-046, ven-042, ven-080 - fixed (self-scope)
- ven-021 Akali - false positive / not reproducible (see Phase 1)
- ven-109 Illaoi, ven text-spacing artifacts (030/050/035/052/088) - low, open
