(function (root) { const RB = root.RB = root.RB || {};
  // Equipment-Effekte (gedruckte Effektzeilen nach der Equip-Zeile). Pro Karten-Code ein Objekt, das cards.<set>.*.js per define(code, Object.assign({ textDe }, RB.EquipFx[code])) einbindet.
  // Regel: Effekte eines angelegten Equipments beziehen sich mit "ich/me" auf die angelegte Einheit (equipTriggers, equipMightExtra, equipBonusDamage, swapHoldConquer, cantBeMovedByEnemy).
  const H = RB.Cards.H, defs = RB.Cards.defs, { enemy, ids } = H;
  const isBf = z => z === 'bf0' || z === 'bf1';
  const gearOf = (c, code) => c.card ? c.E.equipmentOf(c.state, c.card).find(g => defs[g.defId].code === code) : null;
  const hereEnemies = c => (c.card && isBf(c.card.zone) ? c.E.unitsAtZone(c.state, c.card.zone).filter(u => u.controller !== c.controller) : []);
  const self = (on, text, o) => Object.assign({ on, who: 'self', text }, o);
  const atkDef = (text, o) => [self('attack', text, o), self('defend', text, o)];
  const tok = (c, id, loc, o) => c.E.createToken(c.state, c.controller, id, loc, o);
  const FX = RB.EquipFx = {
    // Trinity Force
    'sfd-115': { equipTriggers: [self('hold', 'Trinity Force: I hold - score 1 point.', { resolve(c) { c.E.addPoints(c.state, c.controller, 1, 'Trinity Force'); c.log('scores 1 point (Trinity Force).'); } })] },
    // Boneshiver
    'sfd-118': { equipTriggers: [self('conquer', 'Boneshiver: I conquer - channel 1 rune exhausted.', { resolve(c) { c.E.channel(c.state, c.controller, 1, true); } })] },
    // Doran's Ring
    'sfd-124': { equipTriggers: [self('conquer', "Doran's Ring: I conquer - discard 1, then draw 1.", {
      steps: [c => { if (c.me.hand.length) c.askCards({ key: 'd', prompt: "Doran's Ring: choose a card to discard.", candidates: ids(c.me.hand), min: 1, max: 1 }); },
        c => { for (const id of (c.mem.d || [])) c.E.discard(c.state, c.controller, id); c.draw(1); }] })] },
    // Cull
    'sfd-134': { equipTriggers: [self('conquer', 'Cull: I conquer - play a Gold gear token exhausted.', { resolve(c) { tok(c, 'gold', 'base', { exhausted: true }); } })] },
    // Last Rites
    'sfd-150': { equipTriggers: ['conquer', 'hold'].map(on => self(on, 'Last Rites: I ' + on + ' - you may play a unit from your trash.', {
      steps: [c => { const cands = c.me.trash.filter(x => defs[x.defId].type === 'unit' && c.canPlay(x, { to: 'base' })); if (cands.length) c.askCards({ key: 'u', prompt: 'Last Rites: you may play a unit from your trash (pay its costs).', candidates: ids(cands), min: 0, max: 1 }); },
        c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (u && u.zone === 'trash') c.playFree(u, { to: 'base' }); }] })) },
    // Recurve Bow
    'sfd-016': { equipTriggers: atkDef('Recurve Bow: deal 2 to an enemy unit here.', { condition: c => hereEnemies(c).length > 0,
      targets: [{ key: 'u', prompt: 'Recurve Bow: choose an enemy unit here (2 damage).', min: 1, max: 1, cand: c => ids(hereEnemies(c)) }],
      resolve(c) { const u = c.tc('u')[0]; if (u) c.damage(u, 2); } }) },
    // Eye of the Herald
    'sfd-153': { equipTriggers: [self('move', 'Eye of the Herald: I move - play a 1 Recruit unit token here.', { condition: c => !!c.card, resolve(c) { if (c.card) tok(c, 'recruit', c.card.zone, { played: true }); } })] },
    // Forgefire Cape
    'sfd-190': { equipTriggers: atkDef('Forgefire Cape: deal 2 to all enemy units here.', { condition: c => hereEnemies(c).length > 0, resolve(c) { for (const u of hereEnemies(c)) c.damage(u, 2); } }) },
    // Rabadon's Deathcrown
    'sfd-191': { equipBonusDamage: (state, g, info) => (info.controller === g.controller && (info.kind === 'spell' || info.kind === 'ability') ? 3 : 0) },
    // Skyfall of Areion
    'sfd-030': { swapHoldConquer: true },
    // Blighted Battleaxe
    'unl-019': { equipTriggers: [{ on: 'endOfTurn', who: 'you', text: "Blighted Battleaxe: end of turn - I didn't conquer: unattach this and deal 4 to me.",
      condition: c => !!c.card && !!gearOf(c, 'unl-019') && c.card.conqTurn !== c.state.turn,
      resolve(c) { const g = gearOf(c, 'unl-019'), u = c.card; if (!g || !u) return; c.E.detach(c.state, g); c.log('unattaches Blighted Battleaxe.'); c.damage(u, 4); } }] },
    // Hextech Gauntlets
    'unl-188': { equipTriggers: [self('conquer', 'Hextech Gauntlets: I conquer with 3+ excess damage - draw 1.', { condition: c => (c.ev.excess || 0) >= 3, resolve(c) { c.draw(1); } })] },
    // Jagged Cutlass
    'ven-073': { cantBeMovedByEnemy: true },
    // Hand Hammer
    'ven-027': { equipMightExtra: (state, g, u) => (isBf(u.zone) && RB.Engine._.E.unitsAtZone(state, u.zone).filter(x => x !== u && x.controller === u.controller).length === 1 ? 2 : 0) },
    // Pendulum Blade
    'ven-011': { equipTriggers: [self('move', 'Pendulum Blade: I move to a battlefield - +2 Might this turn.', { condition: c => !!c.card && isBf(c.ev.to), resolve(c) { if (c.card) { c.E.addMod(c.card, { might: 2, until: 'endOfTurn' }); c.log('gets +2 Might this turn.'); } } })] },
    // Sacred Shears
    'sfd-172': { equipTriggers: [{ on: 'death', deathknell: true, who: 'self', text: 'Sacred Shears: Deathknell - draw 1.', resolve(c) { c.draw(1); } }] },
    // Brutalizer
    'sfd-042': { equipMightExtra: (state, g) => (g.attachTurn === state.turn ? 2 : 0) },
    // Warmog's Armor
    'sfd-108': { equipTriggers: [self('conquer', "Warmog's Armor: I conquer - buff me.", { resolve(c) { if (c.card) c.E.buffCard(c.state, c.card); } })] },
    // World Atlas
    'sfd-086': { equipTriggers: [self('hold', 'World Atlas: I hold - play two Gold gear tokens exhausted.', { resolve(c) { tok(c, 'gold', 'base', { exhausted: true }); tok(c, 'gold', 'base', { exhausted: true }); } })] },
    // Hunter's Machete
    'unl-096': { gives: ['Hunt'] },
    // Soul Sword
    'unl-039': { equipMightExtra: (state, g) => (RB.Engine._.E.hasLevel(state, g.controller, 3) ? 1 : 0) }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
