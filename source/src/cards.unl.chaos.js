(function (root) { const RB = root.RB = root.RB || {};
  // Unleashed (UNL), Gruppe chaos. Jede Karte mit RB.Cards.define('unl-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md und docs/AGENT_BRIEF_CARDS.md.
  // Offene Karten: node tools/todo-cards.js UNL <Gruppe>   (Engine-Wuensche: test/requests/unl.chaos.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;   // Engine-Helfer fuer statische Hooks

  const discardStep = (key, n) => c => { for (const id of c.mem[key] || []) c.E.discard(c.state, c.controller, id); };
  const askDiscard = (key, prompt) => c => { c.askCards({ key, prompt, candidates: ids(c.me.hand), min: 1, max: 1 }); };
  const enemyAt = c => c.E.unitsAtZone(c.state, c.ev.bf).filter(u => u.controller !== c.controller);

  // Bewitching Spirit: Wenn du mich spielst, waehle einen Spieler. Er wirft 1 Karte ab.
  define('unl-121', { textDe: 'Wenn du mich spielst, wähle einen Spieler. Er wirft 1 Karte ab.',
    triggers: [{ on: 'play', text: 'I am played: a player discards 1 card.',
      steps: [c => c.askOption({ key: 'pl', prompt: 'Bewitching Spirit: which player discards 1 card?', options: ['You', 'Opponent'] }),
        c => { const p = c.mem.pl === 1 ? c.oppIdx : c.controller; c.mem.who = p; const h = c.state.players[p].hand;
          if (h.length) c.askCards({ key: 'd', prompt: 'Bewitching Spirit: discard 1 card.', candidates: ids(h), min: 1, max: 1, player: p === c.controller ? undefined : p }); },
        c => { const p = c.mem.who; for (const id of c.mem.d || []) c.E.discard(c.state, p, id); c.log('makes ' + (p === c.controller ? 'themselves' : 'the opponent') + ' discards 1 card.'); }] }] });

  // Evershade Stalker: Wenn du mich spielst, wirf 1 ab, dann ziehe 1.
  define('unl-123', { textDe: 'Wenn du mich spielst, wirf 1 Karte ab, dann ziehe 1.',
    triggers: [{ on: 'play', text: 'I am played: discard, then draw.',
      steps: [askDiscard('d', 'Evershade Stalker: discard 1 card.'), c => { discardStep('d')(c); c.draw(1); }] }] });

  // Isolate: Bewege eine gegnerische Einheit von einem Battlefield in ihre Basis. Dann, wenn dort eine gegnerische Einheit allein ist, ziehe 1.
  define('unl-124', { textDe: 'Bewege eine gegnerische Einheit von einem Battlefield in ihre Basis. Dann, wenn dort eine gegnerische Einheit allein ist, ziehe 1.',
    targets: [{ key: 'unit', prompt: 'Isolate: choose an enemy unit at a battlefield.', min: 1, max: 1, cand: c => ids(atBf(enemy(c))) }],
    resolve(c) { const u = c.tc('unit')[0]; if (!u || u.zone === 'base') return; const bf = u.zone;
      if (!c.E.moveUnit(c.state, u, 'base')) return; c.log('moves ' + c.E.cardName(u) + ' to base.');
      const left = c.E.unitsAtZone(c.state, bf).filter(x => x.controller !== c.controller);
      if (left.length === 1) c.draw(1); } });

  // Lunar Boon: Reaction. Wirf 1 ab, dann ziehe 2.
  define('unl-125', { textDe: 'Reaction. Wirf 1 Karte ab, dann ziehe 2.',
    steps: [askDiscard('d', 'Lunar Boon: discard 1 card.'), c => { discardStep('d')(c); c.draw(2); }] });

  // Megatusk: Gib 3 XP aus: Deine Einheiten hier erhalten in diesem Zug Ganking.
  define('unl-126', { textDe: 'Gib 3 XP aus: Deine Einheiten hier erhalten in diesem Zug Ganking.',
    activated: [{ text: 'Spend 3 XP: your units here get Ganking this turn.', cost: { xp: 3 }, condition: c => !!c.card,
      resolve(c) { if (!c.card) return; const us = c.E.unitsAtZone(c.state, c.card.zone).filter(u => u.controller === c.controller);
        for (const u of us) c.E.addMod(u, { keywords: ['Ganking'], until: 'endOfTurn' }); c.log('gives ' + us.length + ' unit(s) Ganking (this turn).'); } }] });

  // Mister Root: Accelerate. Wenn ich mich zu einem Battlefield bewege, erhalte 2 XP.
  define('unl-127', { textDe: 'Accelerate. Wenn ich mich zu einem Battlefield bewege, erhalte 2 XP.',
    triggers: [{ on: 'move', who: 'self', text: 'I move to a battlefield: 2 XP.', condition: c => c.ev.to !== 'base',
      resolve(c) { c.E.gainXP(c.state, c.controller, 2, 'Mister Root'); } }] });

  // Star-Crossed: Reaction. Gib eine eigene und eine gegnerische Einheit auf die Hand ihrer Besitzer zurueck.
  define('unl-128', { textDe: 'Reaction. Gib eine eigene und eine gegnerische Einheit auf die Hand ihrer Besitzer zurück.',
    targets: [{ key: 'mine', prompt: 'Star-Crossed: choose a friendly unit.', min: 1, max: 1, cand: c => ids(friendly(c)) },
      { key: 'foe', prompt: 'Star-Crossed: choose an enemy unit.', min: 1, max: 1, cand: c => ids(enemy(c)) }],
    resolve(c) { for (const k of ['mine', 'foe']) { const u = c.tc(k)[0]; if (u) { c.E.returnToHand(c.state, u); c.log('returns ' + c.E.cardName(u) + ' to hand.'); } } } });

  // Vicious Snapjaws: Wenn eine andere eigene Einheit stirbt, erhalte 1 XP.
  define('unl-129', { textDe: 'Wenn eine andere eigene Einheit stirbt, erhalte 1 XP.',
    triggers: [{ on: 'death', who: 'you', text: 'Another friendly unit dies: 1 XP.', condition: c => !!c.card && c.ev.cardId !== c.card.id && (c.ev.ctype === 'unit' || c.ev.ctype === 'token'),
      resolve(c) { c.E.gainXP(c.state, c.controller, 1, 'Vicious Snapjaws'); } }] });

  // Walking Roost: Deflect. Wenn du mich spielst, waehle einen Gegner. Er spielt einen 1-Macht-Bird-Token mit Deflect.
  define('unl-130', { textDe: 'Deflect. Wenn du mich spielst, wähle einen Gegner. Er spielt einen Bird-Token (1 Macht, Deflect).',
    triggers: [{ on: 'play', text: 'I am played: the opponent plays a Bird token.',
      resolve(c) { if (c.E.createToken(c.state, c.oppIdx, 'bird', 'base', { played: true })) c.log('lets the opponent play a Bird token.'); } }] });

  // Abandon: Reaction. Kontere einen Zauber; er geht stattdessen auf die Hand seines Besitzers. Predict.
  define('unl-131', { textDe: 'Reaction. Kontere einen Zauber; er geht stattdessen zurück auf die Hand seines Besitzers. Predict.',
    targets: [{ key: 'sp', prompt: 'Abandon: choose a spell on the chain.', min: 1, max: 1, cand: c => c.E.spellItems(c.state).filter(it => it.cardId !== c.cardId).map(it => it.cardId) }],
    steps: [c => { const sp = c.tc('sp')[0]; if (!sp) return; const id = sp.id;
      if (c.E.counterSpell(c.state, id)) { const k = c.E.getCard(c.state, id); if (k && k.zone === 'trash') c.E.moveCardTo(c.state, k, 'hand'); c.log('counters ' + c.E.cardName(k) + ' and returns it to hand.'); } }].concat(H.predictSteps(1, 'p')) });

  // Angler Beast: Wenn du mich spielst, gib alle Einheiten mit 2 Macht oder weniger auf die Hand ihrer Besitzer zurueck.
  define('unl-132', { textDe: 'Wenn du mich spielst, gib alle Einheiten mit 2 Macht oder weniger auf die Hand ihrer Besitzer zurück.',
    triggers: [{ on: 'play', text: 'I am played: all units with Might <= 2 return to their owners\' hands.',
      resolve(c) { const us = c.E.unitsOnBoard(c.state).filter(u => c.E.getMight(c.state, u) <= 2);
        for (const u of us) c.E.returnToHand(c.state, u); c.log('returns ' + us.length + ' unit(s) to hand.'); } }] });

  // Existential Dread: Action. Repeat [2]. Betaeube eine angreifende gegnerische Einheit. Ist sie schon betaeubt, gib sie stattdessen auf die Hand zurueck.
  define('unl-134', { textDe: 'Action. Repeat [2]. Betäube eine angreifende gegnerische Einheit. Ist sie schon betäubt, gib sie stattdessen auf die Hand ihres Besitzers zurück.',
    targets: [{ key: 'unit', prompt: 'Existential Dread: choose an attacking enemy unit.', min: 1, max: 1, cand: c => ids(enemy(c).filter(u => u.attacking)) }],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return;
      if (u.stunned) { c.E.returnToHand(c.state, u); c.log('returns the already stunned unit ' + c.E.cardName(u) + ' to hand.'); }
      else { c.E.stunCard(c.state, u, c.controller); c.log('stuns ' + c.E.cardName(u) + '.'); } } });

  // Insightful Investigator: Wenn du mich spielst, waehle einen Gegner. Er zeigt seine Hand. Du darfst 2 XP zahlen, um eine Karte daraus zu waehlen. Dann wirft er sie ab und zieht 1.
  define('unl-135', { textDe: 'Wenn du mich spielst, wähle einen Gegner: Er zeigt seine Hand. Du darfst 2 XP zahlen und eine Karte daraus wählen: Er wirft sie ab und zieht 1.',
    triggers: [{ on: 'play', text: 'I am played: the opponent shows their hand.',
      steps: [c => { const h = c.E.revealHand(c.state, c.controller, c.oppIdx);
          if (h.length && c.canPay({ xp: 2 })) c.askCards({ key: 'pick', prompt: 'Insightful Investigator: pay 2 XP and choose a card (or none)?', candidates: ids(h), min: 0, max: 1, cards: h.map(x => ({ id: x.id, defId: x.defId })) }); },
        c => { const id = (c.mem.pick || [])[0]; if (!id) return; const k = c.E.getCard(c.state, id);
          if (!k || k.zone !== 'hand' || !c.pay({ xp: 2 })) return;
          c.E.discard(c.state, c.oppIdx, id); c.E.draw(c.state, c.oppIdx, 1); c.log('makes the opponent ' + c.E.cardName(k) + ' discard; they draw 1.'); }] }] });

  // Scryer's Bloom: Kommt erschoepft ins Spiel. Toete dies, [1], [T]: Predict 2, dann ziehe 1. Erhalte 1 XP.
  define('unl-136', { textDe: 'Kommt erschöpft ins Spiel. Töte dies, [1], erschöpfen: Predict 2, dann ziehe 1. Erhalte 1 XP.', entersExhausted: true,
    activated: [{ text: 'Kill this, [1], exhaust: Predict 2, then Draw 1 and gain 1 XP.', cost: { exhaust: true, energy: 1, killSelf: true },
      steps: H.predictSteps(2, 'p').concat([c => { c.draw(1); c.E.gainXP(c.state, c.controller, 1, "Scryer's Bloom"); }]) }] });

  // Sinister Poro: Wenn ich angreife, darfst du [1] zahlen, um eine gegnerische Einheit hier in ihre Basis zu bewegen.
  define('unl-137', { textDe: 'Wenn ich angreife, darfst du [1] zahlen, um eine gegnerische Einheit hier in ihre Basis zu bewegen.',
    triggers: [{ on: 'attack', who: 'self', text: 'I attack: pay [1] to move an enemy unit here to its base?',
      targets: [{ key: 'unit', prompt: 'Sinister Poro: choose an enemy unit here.', min: 1, max: 1, cand: c => ids(enemyAt(c)) }],
      steps: [c => { if (c.canPay({ energy: 1 })) c.askMay({ key: 'y', prompt: 'Sinister Poro: pay [1] and move the enemy unit to its base?' }); },
        c => { const u = c.tc('unit')[0]; if (c.yes('y') && u && c.pay({ energy: 1 }) && c.E.moveUnit(c.state, u, 'base')) c.log('moves ' + c.E.cardName(u) + ' to base.'); }] }] });

  // Bone Skewer: Hidden. Waehle ein Battlefield. Ein Gegner zeigt seine Hand. Du darfst eine Einheit daraus waehlen. Er spielt sie dorthin ohne Kosten und sie wird betaeubt.
  define('unl-139', { textDe: 'Hidden. Wähle ein Battlefield. Ein Gegner zeigt seine Hand. Du darfst eine Einheit daraus wählen: Er spielt sie auf dieses Battlefield, ohne Kosten, und betäubt sie.',
    targets: [H.pickBf({ prompt: 'Bone Skewer: choose a battlefield.', verb: 'Bone Skewer at' })],
    steps: [
      c => { const h = c.E.revealHand(c.state, c.controller, c.oppIdx);
        const us = h.filter(x => defs[x.defId].type === 'unit'); if (us.length) c.askCards({ key: 'u', prompt: 'Bone Skewer: choose a unit (or none) for the opponent to play.', candidates: ids(us), min: 0, max: 1, cards: h.map(x => ({ id: x.id, defId: x.defId })) }); },
      c => { const k = c.E.getCard(c.state, (c.mem.u || [])[0]); const bf = c.E.getBf(c.state, H.chosenBf(c, '_bf')); if (!k || k.zone !== 'hand' || !bf) return;
        if (c.playFree(k, { to: bf.id, ignoreEnergy: true, ignorePower: true, player: c.oppIdx }) !== false && k.zone === bf.id) { c.E.stunCard(c.state, k, c.controller); c.log('makes the opponent ' + c.E.cardName(k) + ' to ' + c.E.bfName(c.state, bf.id) + ' play; it is stunned.'); } }] });

  // Evelynn, Entrancing: Hidden, Backline. Wenn du mich verdeckt auf deinem Zug spielst, darfst du eine gegnerische Einheit an einem anderen Ort zu meinem Battlefield bewegen.
  define('unl-141', { textDe: 'Hidden. Backline. Wenn du mich in deinem Zug verdeckt ausspielst, darfst du eine gegnerische Einheit an einem anderen Ort zu meinem Battlefield bewegen.',
    triggers: [{ on: 'play', text: 'I am revealed: move an enemy unit to my battlefield?', condition: c => !!c.ev.fromHidden && c.state.active === c.controller && c.ev.to !== 'base',
      targets: [{ key: 'unit', anyLoc: true, prompt: 'Evelynn: choose up to one enemy unit at another location.', min: 0, max: 1, cand: c => ids(enemy(c).filter(u => u.zone !== c.ev.to)) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u && u.zone !== c.ev.to && c.E.moveUnit(c.state, u, c.ev.to)) c.log('moves ' + c.E.cardName(u) + ' to ' + c.E.bfName(c.state, c.ev.to) + '.'); } }] });

  // Heedless Resurrection: Reaction. Zusatzkosten: toete eine eigene Einheit. Spiele eine Einheit aus deinem Trash mit Energie- und Power-Kosten nicht ueber denen der getoeteten, ohne Kosten.
  define('unl-142', { textDe: 'Reaction. Zusatzkosten: Töte eine eigene Einheit. Spiele eine Einheit aus deinem Trash, die höchstens so viel Energie und Power kostet wie die getötete, ohne Kosten.',
    targets: [{ key: 'sac', prompt: 'Heedless Resurrection: kill a friendly unit (additional cost).', cost: true, costAction: 'kill', min: 1, max: 1, cand: c => ids(friendly(c)) }],
    steps: [c => { const k = c.tc('sac')[0]; if (!k) return; const d = defs[k.defId], e = d.energy || 0, pw = d.power || 0;
        const cand = c.me.trash.filter(x => defs[x.defId].type === 'unit' && (defs[x.defId].energy || 0) <= e && (defs[x.defId].power || 0) <= pw);
        if (cand.length) c.askCards({ key: 'u', prompt: 'Heedless Resurrection: choose a unit from your trash.', candidates: ids(cand), min: 1, max: 1, cards: cand.map(x => ({ id: x.id, defId: x.defId })) }); },
      c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (u && u.zone === 'trash' && c.playFree(u, { ignoreEnergy: true, ignorePower: true, to: 'base' }) !== false) c.log('plays ' + c.E.cardName(u) + ' from the trash.'); }] });

  // Kha'Zix, Mutating Horror: Ambush. Wenn ich angreife oder verteidige und eine gegnerische Einheit hier allein ist, erhalte +2 Macht (diesen Zug) und 2 XP.
  const khazix = on => ({ on, who: 'self', text: 'I ' + (on === 'attack' ? 'attack' : 'defend') + ' against a single unit: +2 Might, 2 XP.',
    condition: c => !!c.card && c.E.unitsAtZone(c.state, c.card.zone).filter(u => u.controller !== c.controller).length === 1,
    resolve(c) { if (!c.card) return; c.E.addMod(c.card, { might: 2, until: 'endOfTurn' }); c.E.gainXP(c.state, c.controller, 2, "Kha'Zix"); c.log('gets +2 Might this turn and 2 XP.'); } });
  define('unl-143', { textDe: 'Ambush. Wenn ich angreife oder verteidige und eine gegnerische Einheit hier allein ist: +2 Macht in diesem Zug und 2 XP.', triggers: [khazix('attack'), khazix('defend')] });

  // Pyke, Returned: Hidden, Backline. Einmal pro Zug: wenn eine gegnerische Einheit stirbt, waehrend ich an einem Battlefield bin, spiele ein Gold erschoepft.
  define('unl-145', { textDe: 'Hidden. Backline. Einmal pro Zug: Wenn eine gegnerische Einheit stirbt, während ich an einem Battlefield bin, spiele ein Gold-Gear (erschöpft).',
    triggers: [{ on: 'death', who: 'opp', oncePerTurn: true, text: 'Enemy unit dies: play a Gold exhausted.',
      condition: c => !!c.card && c.card.zone !== 'base' && (c.ev.ctype === 'unit' || c.ev.ctype === 'token'),
      resolve(c) { c.E.playGold(c.state, c.controller, 1); c.log('plays a Gold (exhausted).'); } }] });

  // Cursed Sarcophagus: Wenn du dies spielst, verbanne alle Einheiten aus deinem Trash. Erschoepfen: Spiele eine damit verbannte Einheit (Kosten zahlen).
  const sarcCand = c => ((c.card && c.card.sarc) || []).map(id => c.E.getCard(c.state, id)).filter(u => u && u.zone === 'banished' && u.owner === c.controller);
  define('unl-148', { textDe: 'Wenn du dies spielst, verbanne alle Einheiten aus deinem Trash. Erschöpfen: Spiele eine damit verbannte Einheit (Kosten bezahlen).',
    triggers: [{ on: 'play', text: 'I am played: banish all units from your trash.',
      resolve(c) { if (!c.card) return; const us = c.me.trash.filter(x => defs[x.defId].type === 'unit'); c.card.sarc = (c.card.sarc || []).concat(ids(us));
        for (const u of us) c.E.banish(c.state, u); c.log('banishes ' + us.length + ' unit(s) from the trash.'); } }],
    activated: [{ text: 'Exhaust: play a unit banished with this gear (pay its cost).', cost: { exhaust: true }, condition: c => sarcCand(c).length > 0,
      steps: [c => { const cand = sarcCand(c); if (cand.length) c.askCards({ key: 'u', prompt: 'Cursed Sarcophagus: choose a banished unit to play.', candidates: ids(cand), min: 1, max: 1, cards: cand.map(x => ({ id: x.id, defId: x.defId })) }); },
        c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (u && u.zone === 'banished' && c.playFree(u, { to: 'base' }) !== false) c.log('plays ' + c.E.cardName(u) + ' from banishment.'); }] }] });

  // Diana, No Longer Human: Ambush. Wenn du einen Zauber spielst, erhalte +2 Macht in diesem Zug.
  define('unl-149', { textDe: 'Ambush. Wenn du einen Zauber spielst, erhalte +2 Macht in diesem Zug.',
    triggers: [{ on: 'played', who: 'you', text: 'You play a spell: +2 Might.', condition: c => !!c.card && c.ev.ctype === 'spell',
      resolve(c) { if (c.card) { c.E.addMod(c.card, { might: 2, until: 'endOfTurn' }); c.log('gets +2 Might this turn.'); } } }] });

})(typeof globalThis !== 'undefined' ? globalThis : this);
