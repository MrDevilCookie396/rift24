(function (root) { const RB = root.RB = root.RB || {};
  // 2v2 (Magma Chamber) card adjustments. Loaded after all card files. No effect on 1v1 games (seats 0/1 are never allies).
  const defs = RB.Cards.defs;
  // ===== 2v2: triggers about "friendly ..." / "you or an ally" also fire for the teammate (who: 'ally' = 'you' in 1v1) =====
  for (const [code, on] of [['ogn-060'], ['ogn-177'], ['ogn-118'], ['ogn-228'], ['rad-114'], ['rad-130'], ['rad-131'], ['rad-156', 'attackAt'], ['sfd-166'], ['sfd-169'], ['sfd-201'], ['unl-129'], ['unl-068'], ['unl-174'], ['unl-193']]) {
    const d = Object.values(defs).find(x => x.code === code || x.id === code);
    if (!d) throw new Error('2v2 ally trigger: unknown card ' + code);
    for (const t of d.triggers) if (t.who === 'you' && (!on || t.on === on)) t.who = 'ally';
  }
  // ===== Rules 359.3.e: cards with instructions that don't depend on their targets still resolve when every target became illegal =====
  for (const id of ['stupefy', 'discipline', 'void_seeker', 'stand_united', 'get_excited', 'hunker_down', 'counter_strike', 'angle_shot', 'cataclysm', 'burn_away', 'consult_the_heavens', 'eclipse', 'abandon',
    'battle_preparations', 'supernova', 'back_off', 'forbidden_technique', 'wages_of_pain', 'smoke_and_mirrors', 'shadows_call', 'deathgrip', 'arcane_shift', 'satchel_charge', 'mirror_image', 'stare_down', 'encore']) {
    if (!defs[id]) throw new Error('partial resolution: unknown card ' + id);
    defs[id].partial = true;
  }
  for (const id of ['teemo_strategist', 'gust_monk', 'bomb']) defs[id].triggers[0].partial = true;
  // "Choose an opponent" / "an opponent reveals": in 2v2 the controller picks which one before the effect runs (engine: def.chooseOpp)
  for (const d of Object.values(defs)) if (/choose an opponent|an opponent reveals/i.test(d.text || '')) d.chooseOpp = true;
})(typeof globalThis !== 'undefined' ? globalThis : this);
