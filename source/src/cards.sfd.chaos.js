(function (root) { const RB = root.RB = root.RB || {};
  // Karten der Domaene Chaos (Spiritforged). Jede Karte mit RB.Cards.define('sfd-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md.
  // Offene Karten: node tools/todo-cards.js SFD Chaos
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;


  const EE = () => RB.Engine._.E;
  const CHAOS = { power: 1, domains: ['Chaos'] };   // [C] der Domaene Chaos
  const isBf = z => /^bf\d$/.test(z);

  // ---- Equipment / reine Datenkarten ----
  define('sfd-124', { ...RB.EquipFx['sfd-124'], textDe: 'Equip [C]. +1 Macht für die Einheit.' });                                  // Doran's Ring
  define('sfd-133', { textDe: 'Equip [C]. +2 Macht und Ganking für die Einheit.', gives: ['Ganking'] });                                  // Boots of Swiftness
  define('sfd-134', { ...RB.EquipFx['sfd-134'], textDe: 'Equip [C]. +1 Macht für die Einheit.' });                                  // Cull
  define('sfd-127', { textDe: 'Weaponmaster: when you play me, you may attach a friendly Equipment to me for [A] less, even if it is already attached.' });   // Master Bingwen
  define('sfd-150', { ...RB.EquipFx['sfd-150'], textDe: 'Equip: [C], recycle 2 Karten aus deinem Friedhof. +2 Macht für die Einheit.' });   // Last Rites

  // ---- Einheiten ----
  define('sfd-121', { textDe: 'Wenn du eine Karte verdeckt spielst (aufdeckst), spiele ein Gold (erschöpft).',   // Black Market Broker
    triggers: [{ on: 'played', who: 'you', text: 'Card played from hidden: Gold (exhausted).', condition: c => !!c.ev.fromHidden,
      resolve(c) { c.E.playGold(c.state, c.controller, 1); c.log('plays a Gold (exhausted).'); } }] });

  define('sfd-123', { textDe: 'Wenn ich mich zu einem Battlefield bewege, wirf 1 Karte ab. Wenn ich einen Kampf gewinne, ziehe 1.',   // Corrupt Enforcer
    triggers: [
      { on: 'move', who: 'self', text: 'I move to a battlefield: discard 1 card.', condition: c => isBf(c.ev.to),
        steps: [c => { c.askCards({ key: 'd', prompt: 'Corrupt Enforcer: discard 1 card.', candidates: ids(c.me.hand), min: 1, max: 1 }); },
          c => { for (const id of c.mem.d || []) { const k = c.E.getCard(c.state, id); if (k && k.zone === 'hand') c.E.discard(c.state, c.controller, id); } }] },
      { on: 'winCombat', who: 'self', text: 'I win a combat: Draw 1.', resolve(c) { c.draw(1); } }] });

  define('sfd-125', { textDe: 'Wenn ich mich zu einem Battlefield bewege, darfst du [C] bezahlen, um eine eigene Einheit zum selben Battlefield zu bewegen.',   // Fae Porter
    triggers: [{ on: 'move', who: 'self', text: 'I move: pay [C] to bring a unit along?', condition: c => isBf(c.ev.to) && c.canPay(CHAOS),
      steps: [c => { c.mem.to = c.ev.to; c.askMay({ key: 'm', prompt: 'Fae Porter: pay [C] and move a friendly unit to this battlefield?' }); },
        c => { if (!c.yes('m')) return; const cand = ids(H.mine(c).filter(u => u.zone !== c.mem.to)); if (!cand.length || !c.canPay(CHAOS)) return;
          c.askCards({ key: 'u', prompt: 'Choose a friendly unit to move to the battlefield.', candidates: cand, min: 1, max: 1 }); },
        c => { const id = (c.mem.u || [])[0]; if (!id || !c.yes('m')) return; const u = c.E.getCard(c.state, id); if (!u || u.zone === c.mem.to || !c.pay(CHAOS)) return;
          c.E.moveUnit(c.state, u, c.mem.to); c.log('moves ' + c.E.cardName(u) + ' to ' + c.E.bfName(c.state, c.mem.to) + '.'); }] }] });

  define('sfd-126', { textDe: 'Wenn du an einem Battlefield verteidigst, darfst du mich dorthin bewegen.',   // Loyal Pup
    triggers: [{ on: 'defendAt', who: 'you', text: 'You defend: move Loyal Pup there?', condition: c => !!c.card && c.card.zone !== c.ev.bf,
      steps: [c => { c.mem.bf = c.ev.bf; c.askMay({ key: 'm', prompt: 'Loyal Pup: move to the defended battlefield?' }); },
        c => { const u = c.card; if (!c.yes('m') || !u || u.zone === c.mem.bf) return; if (c.E.moveUnit(c.state, u, c.mem.bf)) { c.E.joinDefense(c.state, u); c.log('moves Loyal Pup to ' + c.E.bfName(c.state, c.mem.bf) + '.'); } }] }] });

  define('sfd-128', { textDe: 'Wenn ich verteidige, darfst du mich töten, um eine angreifende Einheit in ihre Basis zu bewegen.',   // Overzealous Fan
    triggers: [{ on: 'defend', who: 'self', text: 'I defend: kill me to send an attacker back?',
      condition: c => !!c.card && c.E.unitsOnBoard(c.state).some(u => u.attacking && u.zone !== 'base'),
      steps: [c => { c.askMay({ key: 'm', prompt: 'Overzealous Fan: kill me to move an attacking unit to its base?' }); },
        c => { if (!c.yes('m') || !c.card || c.card.zone === 'trash') return;
          const att = ids(c.E.unitsOnBoard(c.state).filter(u => u.attacking && u.zone !== 'base')); if (!att.length) return;
          c.E.kill(c.state, c.card); c.log('kills Overzealous Fan.');
          c.askCards({ key: 'a', prompt: 'Choose an attacking unit to move to its base.', candidates: att, min: 1, max: 1 }); },
        c => { const u = c.E.getCard(c.state, (c.mem.a || [])[0]); if (u && u.zone !== 'base' && u.zone !== 'trash') { c.E.moveUnit(c.state, u, 'base'); c.log('moves ' + c.E.cardName(u) + ' to base.'); } }] }] });

  define('sfd-130', { textDe: 'Wenn ich mich bewege, spiele ein Gold (erschöpft).',   // Treasure Hunter
    triggers: [{ on: 'move', who: 'self', text: 'I move: Gold (exhausted).', resolve(c) { c.E.playGold(c.state, c.controller, 1); c.log('plays a Gold (exhausted).'); } }] });

  define('sfd-131', { textDe: 'Accelerate. Ich habe Assault in Höhe der Anzahl gegnerischer Einheiten hier.', keywords: { Assault: false },   // Ancient Warmonger
    grants: (state, src, target) => { if (target.id !== src.id) return []; const n = EE().unitsAtZone(state, src.zone).filter(u => RB.foe(u.controller, src.controller)).length; return n ? ['Assault ' + n] : []; } });

  define('sfd-132', { textDe: 'Wenn du mich spielst, gib eine andere eigene Einheit und eine gegnerische Einheit auf die Hand ihrer Besitzer zurück.',   // Beast Below
    triggers: [{ on: 'play', text: 'I am played: a friendly unit and an enemy unit return to their owners\' hands.',
      targets: [{ key: 'mine', prompt: 'Beast Below: choose another friendly unit (return to hand).', min: 1, max: 1, skipIfNone: true, cand: c => ids(friendly(c)).filter(id => id !== c.cardId) },
        { key: 'theirs', prompt: 'Beast Below: choose an enemy unit (return to hand).', min: 1, max: 1, skipIfNone: true, cand: c => ids(enemy(c)) }],
      resolve(c) { for (const u of [c.tc('mine')[0], c.tc('theirs')[0]]) if (u && c.E.isUnit(u) && (u.zone === 'base' || isBf(u.zone))) { c.E.returnToHand(c.state, u); c.log('returns ' + c.E.cardName(u) + ' to hand.'); } } }] });

  define('sfd-137', { textDe: 'Wenn ich mich von einem Battlefield wegbewege, erhalte ich +2 Macht in diesem Zug.',   // Harpoon Squad
    triggers: [{ on: 'move', who: 'self', text: 'I leave a battlefield: +2 Might.', condition: c => isBf(c.ev.from) && !!c.card,
      resolve(c) { if (c.card) { c.E.addMod(c.card, { might: 2, until: 'endOfTurn' }); c.log('gets +2 Might this turn.'); } } }] });

  define('sfd-138', { textDe: 'Hidden. Wenn du mich spielst, darfst du eine andere Einheit auf einem Battlefield mit 3 Macht oder weniger auf die Hand ihres Besitzers zurückgeben.',   // Windsinger
    triggers: [{ on: 'play', text: 'I am played: return a unit (Might <= 3) to hand?',
      targets: [{ key: 'unit', prompt: 'Choose up to one other unit at a battlefield with 3 Might or less.', min: 0, max: 1,
        cand: c => ids(atBf(c.E.unitsOnBoard(c.state))).filter(id => id !== c.src.id && c.E.getMight(c.state, c.E.getCard(c.state, id)) <= 3) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u && u.zone !== 'hand' && u.zone !== 'base') { c.E.returnToHand(c.state, u); c.log('returns ' + c.E.cardName(u) + ' to hand.'); } } }] });

  define('sfd-140', { textDe: 'Wenn du mich spielst, darfst du einen Zauber mit Energiekosten bis 3 aus deinem Friedhof spielen (ohne Energie, Power zahlen). Danach recycle ihn.',   // Fizz, Trickster
    triggers: [{ on: 'play', text: 'I am played: play a spell (Energy <= 3) from your trash?',
      condition: c => c.me.trash.some(k => { const d = defs[k.defId]; return d.type === 'spell' && (d.energy || 0) <= 3; }),
      steps: [c => { const cand = c.me.trash.filter(k => { const d = defs[k.defId]; return d.type === 'spell' && (d.energy || 0) <= 3 && c.canPlay(k, { ignoreEnergy: true }); });
          if (cand.length) c.askCards({ key: 's', prompt: 'Fizz: choose a spell (Energy <= 3) from your trash (ignoring its Energy cost, then recycled).', candidates: ids(cand), min: 0, max: 1, cards: cand.map(k => ({ id: k.id, defId: k.defId })) }); },
        c => { const k = c.E.getCard(c.state, (c.mem.s || [])[0]); if (k && k.zone === 'trash') { c.playFree(k, { ignoreEnergy: true, recycleAfter: true }); c.log('plays ' + c.E.cardName(k) + ' from the trash.'); } }] }] });

  define('sfd-142', { textDe: 'Wenn du mich mit einem Zauber wählst, ziehe 1.',   // Jae Medarda
    triggers: [{ on: 'chosen', who: 'you', text: 'I was chosen by a spell: Draw 1.', condition: c => c.ev.cardId === c.src.id && c.ev.by === 'spell', resolve(c) { c.draw(1); } }] });

  define('sfd-143', { textDe: 'Accelerate. Wenn du in diesem Zug mindestens 2 Power ausgegeben hast, habe ich +2 Macht und Ganking.',   // Sivir, Mercenary
    mightMod: (state, src, target) => (target.id === src.id && (state.players[src.controller].spentPower || 0) >= 2 ? 2 : 0),
    grants: (state, src, target) => (target.id === src.id && (state.players[src.controller].spentPower || 0) >= 2 ? ['Ganking'] : []) });

  define('sfd-148', { textDe: 'Deflect. Das erste Mal, dass ich in einem Zug einen Kampf gewinne, punktest du 1. Wenn ich im Kampf sterbe, wähle einen Gegner: er punktet 1.',   // Draven, Audacious
    triggers: [
      { on: 'winCombat', who: 'self', oncePerTurn: true, text: 'I win the first combat: 1 point.', resolve(c) { c.E.addPoints(c.state, c.controller, 1, 'Draven'); } },
      { on: 'death', who: 'self', text: 'I die in combat: the opponent scores 1.', condition: c => !!c.ev.inCombat, resolve(c) { c.E.addPoints(c.state, c.oppIdx, 1, 'Draven'); c.log('gives the opponent 1 point.'); } }] });

  define('sfd-149', { textDe: 'Wenn du mich spielst, wirf 1 Karte ab, dann ziehe 2. Optionale Zusatzkosten, die du bezahlst, kosten [1] oder [A] weniger.',   // Ezreal, Prodigy
    extraCostAura: () => ({ either: 1 }),
    triggers: [{ on: 'play', text: 'I am played: Discard 1, Draw 2.',
      steps: [c => { c.askCards({ key: 'd', prompt: 'Ezreal: discard 1 card.', candidates: ids(c.me.hand), min: 1, max: 1 }); },
        c => { for (const id of c.mem.d || []) { const k = c.E.getCard(c.state, id); if (k && k.zone === 'hand') c.E.discard(c.state, c.controller, id); } c.draw(2); }] }] });

  // ---- Gear ----
  define('sfd-139', { textDe: 'Hidden. Wenn du dies verdeckt spielst, lege es an eine eigene Einheit hier an. Equip [C]. +2 Macht für die Einheit.',   // Edge of Night
    triggers: [{ on: 'play', who: 'self', text: 'Played from hidden: attach to a friendly unit here.', condition: c => !!c.ev.fromHidden && !!c.card,
      targets: [{ key: 'unit', prompt: 'Choose a friendly unit here to attach Edge of Night to.', min: 1, max: 1, cand: c => ids(H.mine(c)).filter(id => c.E.getCard(c.state, id).zone === c.ev.hiddenAt) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u && c.card && c.card.zone === 'base' && c.E.attach(c.state, c.card, u, c.controller)) c.log('attaches Edge of Night to ' + c.E.cardName(u) + ' an.'); } }] });

  define('sfd-144', { textDe: 'Wenn du eine eigene Einheit wählst, darfst du [1] bezahlen und dies erschöpfen, um 1 Karte zu ziehen.',   // Spirit Wheel
    triggers: [{ on: 'chosen', who: 'you', text: 'Friendly unit chosen: pay [1], exhaust, Draw 1?',
      condition: c => c.ev.targetCtrl === c.controller && c.ev.ctype === 'unit' && !!c.card && !c.card.exhausted && c.canPay({ energy: 1 }),
      steps: [c => c.askMay({ key: 'm', prompt: 'Spirit Wheel: pay [1] and exhaust to draw 1 card?' }),
        c => { if (c.yes('m') && c.card && !c.card.exhausted && c.pay({ energy: 1 })) { c.E.exhaust(c.card); c.draw(1); c.log('draws 1 card (Spirit Wheel).'); } }] }] });

  // ---- Zauber ----
  define('sfd-122', { textDe: 'Action. Repeat [C]. Sieh dir die obersten 2 Karten deines Decks an. Ziehe eine, recycle die andere.',   // Called Shot
    steps: [c => { const top = c.E.lookTop(c.state, c.controller, 2); c.mem.ids = top.map(x => x.id);
        if (top.length) c.askCards({ key: 'pick', prompt: 'Called Shot: choose a card for your hand (the other is recycled).', candidates: c.mem.ids, min: 1, max: 1, cards: top.map(x => ({ id: x.id, defId: x.defId })) }); },
      c => { for (const id of c.mem.ids || []) { const k = c.E.getCard(c.state, id); if (!k || k.zone !== 'deck') continue; if ((c.mem.pick || [])[0] === id) c.E.moveToHand(c.state, k); else c.E.recycleCard(c.state, k); } c.log('draws a card and recycles the other.'); }] });

  define('sfd-135', { textDe: 'Action. Gib ein Gear auf die Hand seines Besitzers zurück.',   // Factory Recall
    targets: [{ key: 'gear', prompt: 'Choose a gear.', min: 1, max: 1, cand: c => ids(c.E.gearOnBoard(c.state)) }],
    resolve(c) { const g = c.tc('gear')[0]; if (g && g.zone !== 'hand') { c.E.returnToHand(c.state, g); c.log('returns ' + c.E.cardName(g) + ' to hand.'); } } });

  define('sfd-136', { textDe: 'Reaction. Repeat [2]. Kontere einen Zauber, es sei denn, sein Kontrolleur bezahlt [2].',   // Hard Bargain
    targets: [{ key: 'spell', prompt: 'Choose a spell.', min: 1, max: 1, cand: c => c.E.spellItems(c.state).map(it => it.cardId).filter(id => id !== c.cardId) }],
    steps: [c => { const id = c.t('spell')[0], it = c.E.chainItems(c.state).find(x => x.kind === 'spell' && x.cardId === id); if (!it) return;
        c.mem.ctrl = it.controller;
        if (c.E.canPayFor(c.state, it.controller, { energy: 2 })) c.askOption({ key: 'pay', player: it.controller, prompt: 'Hard Bargain: pay [2] so your spell is not countered?', options: ['Yes, pay [2]', 'No'] }); },
      c => { const id = c.t('spell')[0], it = c.E.chainItems(c.state).find(x => x.kind === 'spell' && x.cardId === id); if (!it) return;
        if (c.mem.pay === 0 && c.E.payFor(c.state, it.controller, { energy: 2 })) { c.log('The controller pays [2]: the spell is not countered.'); return; }
        c.E.counterSpell(c.state, id); c.log('counters a spell.'); }] });

  define('sfd-145', { textDe: 'Hidden. Action. Tausche die Macht zweier Einheiten am selben Battlefield in diesem Zug.',   // Switcheroo
    targets: [{ key: 'a', prompt: 'Choose the first unit at a battlefield.', min: 1, max: 1, cand: c => ids(atBf(c.E.unitsOnBoard(c.state)).filter(u => c.E.unitsAtZone(c.state, u.zone).length >= 2)) },
      { key: 'b', prompt: 'Choose the second unit at the same battlefield.', min: 1, max: 1, cand: c => { const a = c.tc('a')[0]; return ids(a ? c.E.unitsAtZone(c.state, a.zone).filter(u => u.id !== a.id) : atBf(c.E.unitsOnBoard(c.state)).filter(u => c.E.unitsAtZone(c.state, u.zone).length >= 2)); } }],
    resolve(c) { const a = c.tc('a')[0], b = c.tc('b')[0]; if (!a || !b || a.zone !== b.zone || !isBf(a.zone)) return;
      const ma = c.E.getMight(c.state, a), mb = c.E.getMight(c.state, b);
      c.E.addMod(a, { might: mb - ma, until: 'endOfTurn' }); c.E.addMod(b, { might: ma - mb, until: 'endOfTurn' }); c.log('swaps the Might of ' + c.E.cardName(a) + ' and ' + c.E.cardName(b) + ' (this turn).'); } });

  const temptDests = (c, u) => !(u.zone === 'base' || isBf(u.zone)) ? [] : ['base'].concat(c.state.battlefields.map(b => b.id)).filter(z => z !== u.zone && c.E.unitsAtZone(c.state, z).some(x => x.controller === u.controller && x.id !== u.id));
  define('sfd-129', { textDe: 'Repeat [2]. Bewege eine gegnerische Einheit an einen Ort, an dem eine Einheit mit demselben Kontrolleur ist.',   // Temptation
    targets: [H.unitWithDest({ key: 'unit', prompt: 'Choose an enemy unit.', min: 1, max: 1, cand: c => ids(enemy(c)) }, temptDests), H.pickDest('unit', temptDests, { prompt: 'Temptation: Where is the unit moved?' })],
    steps: [c => { const u = c.tc('unit')[0], z = (c.choices._dest || [])[0]; if (!u || !z || u.zone === z || temptDests(c, u).indexOf(z) < 0) return;
        if (c.E.moveUnit(c.state, u, z)) c.log('moves ' + c.E.cardName(u) + ' to ' + (z === 'base' ? 'to base' : c.E.bfName(c.state, z)) + '.'); }] });

  define('sfd-147', { textDe: 'Gib alle Einheiten und Gear auf die Hände ihrer Besitzer zurück.',   // Downwell
    resolve(c) { const all = c.E.gearOnBoard(c.state).concat(c.E.unitsOnBoard(c.state));
      for (const k of all) if (k.zone === 'base' || isBf(k.zone)) c.E.returnToHand(c.state, k);
      c.log('returns all units and gear to their owners\' hands.'); } });

  // Irelia, Graceful: Deine Zauber, die mich waehlen, kosten [1] oder [A] weniger (zielabhaengige Kosten: targetCostAura).
  define('sfd-141', { textDe: 'Deine Zauber, die mich wählen, kosten [1] oder [A] weniger.',
    targetCostAura: (state, src, p, card, targets) => (defs[card.defId].type === 'spell' && targets.indexOf(src.id) >= 0 ? { either: 1 } : null) });

  // Vex, Cheerless: Solange ich im Kampf bin, kosten eigene Zauber [1][A] weniger (mindestens [1]) und gegnerische Zauber [1][A] mehr.
  const inCombatNow = (state, src) => !!(state.showdown && state.showdown.combat && (src.attacking || src.defending));
  define('sfd-146', { textDe: 'Solange ich im Kampf bin, kosten eigene Zauber [1][A] weniger (mindestens [1]) und gegnerische Zauber [1][A] mehr.',
    costAura: (state, src, p, card) => (defs[card.defId].type === 'spell' && inCombatNow(state, src) ? { energy: -1, any: -1, min: 1 } : null),
    enemyCostAura: (state, src, p, card) => (defs[card.defId].type === 'spell' && inCombatNow(state, src) ? { energy: 1, any: 1 } : null) });
})(typeof globalThis !== 'undefined' ? globalThis : this);
