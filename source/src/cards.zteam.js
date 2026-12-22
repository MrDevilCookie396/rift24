(function (root) { const RB = root.RB = root.RB || {};
  // 2v2 (Magma Chamber) card adjustments. Loaded after all card files. No effect on 1v1 games (seats 0/1 are never allies).
  const defs = RB.Cards.defs;
  // ===== 2v2: triggers about "friendly ..." / "you or an ally" also fire for the teammate (who: 'ally' = 'you' in 1v1) =====
  for (const [code, on] of [['ogn-060'], ['ogn-177'], ['ogn-118'], ['ogn-228'], ['rad-114'], ['rad-130'], ['rad-131'], ['rad-156', 'attackAt'], ['sfd-166'], ['sfd-169'], ['sfd-201'], ['unl-129'], ['unl-068'], ['unl-174'], ['unl-193']]) {
    const d = Object.values(defs).find(x => x.code === code || x.id === code);
    if (!d) throw new Error('2v2 ally trigger: unknown card ' + code);
    for (const t of d.triggers) if (t.who === 'you' && (!on || t.on === on)) t.who = 'ally';
  }
  // "Choose an opponent" / "an opponent reveals": in 2v2 the controller picks which one before the effect runs (engine: def.chooseOpp)
  for (const d of Object.values(defs)) if (/choose an opponent|an opponent reveals/i.test(d.text || '')) d.chooseOpp = true;
})(typeof globalThis !== 'undefined' ? globalThis : this);
