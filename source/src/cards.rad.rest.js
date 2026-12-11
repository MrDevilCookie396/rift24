(function (root) { const RB = root.RB = root.RB || {};
  // Radiance (RAD): Restkarten aus dem Abschluss (Schritt 10). Engine-Hooks dazu: docs/CARD_AUTHORING.md, Abschnitt "RAD-Abschluss".
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids } = H;
  const EE = () => RB.Engine._.E;
  const nm = (c, u) => c.E.cardName(u);
  const mineUnits = c => c.E.unitsOnBoard(c.state).filter(u => u.controller === c.controller);
  const enemyUnitSpec = (prompt) => ({ key: 'foe', prompt, min: 1, max: 1, cand: c => ids(c.E.unitsOnBoard(c.state).filter(u => u.controller !== c.controller)) });
  const isDeployGear = card => defs[card.defId].type === 'gear' && !!defs[card.defId].keywords.Deploy;

  // rad-005 Lingering Animus: Ich komme bereit ins Spiel, wenn in diesem Zug eine eigene Einheit oder ein eigenes Gear gestorben ist.
  define('rad-005', { textDe: 'Ich komme bereit ins Spiel, wenn in diesem Zug eine eigene Einheit oder ein eigenes Gear gestorben ist.',
    entersReady: (state, p) => EE().turnFlag(state, 'diedAny:' + p) });

  // rad-006 Scorched Earth: 5 Schaden, beliebig verteilt auf Einheiten an einem einzelnen Battlefield (Punkt fuer Punkt gewaehlt, dann je Einheit EIN Schadensereignis).
  define('rad-006', { textDe: 'Aktion. Füge 5 Schaden zu, beliebig verteilt auf Einheiten an einem einzelnen Battlefield.',
    targets: [H.pickBf({ prompt: 'Scorched Earth: choose a battlefield (divide 5 damage).', verb: 'Divide 5 damage at', cands: c => c.state.battlefields.filter(b => b.units.length).map(b => b.id) })],
    steps: [
      c => { const bf = c.bfPick('bf'); if (!bf) return;
        const us = () => c.E.unitsAtZone(c.state, bf).map(u => u.id); if (c.mem.left === undefined) { c.mem.left = 5; c.mem.al = {}; }
        if (c.mem.asked) { c.mem.asked = false; if (c.mem.u && c.mem.u.length) { const id = c.mem.u[0]; c.mem.al[id] = (c.mem.al[id] || 0) + 1; c.mem.left--; c.mem.u = []; } else c.mem.left = 0; }   // keine waehlbare Einheit (z. B. alle unwaehlbar): Rest verfaellt
        if (c.mem.left > 0 && us().length) { c.mem.asked = true; c.askCards({ key: 'u', prompt: 'Scorched Earth: Which unit takes the next damage? (' + c.mem.left + ')', candidates: us(), min: 1, max: 1 }); return 'repeat'; }
        for (const id in c.mem.al) { const u = c.E.getCard(c.state, id); if (u) c.damage(u, c.mem.al[id]); }
        c.log('distributes 5 damage among units at ' + c.E.bfName(c.state, bf) + '.'); }] });

  // rad-017 Detonation Amplifier (Deploy): Beim Spielen darfst du ein anderes eigenes Objekt toeten, um 1 zu ziehen. Eigene Deathknell-Effekte HIER loesen einmal zusaetzlich aus.
  define('rad-017', { textDe: 'Deploy. Wenn du dies spielst, darfst du eine andere eigene Einheit oder ein anderes eigenes Gear töten, um 1 zu ziehen. Eigene Deathknell-Effekte hier lösen einmal zusätzlich aus.',
    extraDeathknell: (state, src, dead, ev) => (ev && src.zone !== 'base' && ev.zone === src.zone ? 1 : 0),
    triggers: [{ on: 'play', text: 'Played: kill another friendly permanent to draw 1?',
      condition: c => c.E.permanents(c.state).some(x => x.controller === c.controller && x.id !== c.cardId && c.E.getCard(c.state, x.id) && (c.E.isUnit(x) || c.E.isGear(x))),
      steps: [c => c.askCards({ key: 'k', prompt: 'Detonation Amplifier: kill another friendly unit or gear to draw 1 (no choice = no).', min: 0, max: 1,
          candidates: c.E.permanents(c.state).filter(x => x.controller === c.controller && x.id !== c.cardId && (c.E.isUnit(x) || c.E.isGear(x))).map(x => x.id) }),
        c => { const x = c.E.getCard(c.state, (c.mem.k || [])[0]); if (!x || x.controller !== c.controller) return; c.log('kills ' + nm(c, x) + ' and draws 1.'); c.E.kill(c.state, x); c.draw(1); }] }] });

  // rad-019 Firebrand Raider: Bereit; beim Spielen alle gegnerischen Einheiten bereit machen; ALLE anderen Einheiten kommen bereit; Einheiten werden in der Awaken-Phase nicht bereit.
  define('rad-019', { textDe: 'Ich komme bereit ins Spiel. Wenn du mich spielst, mache alle gegnerischen Einheiten bereit. Andere Einheiten kommen bereit ins Spiel. Einheiten werden in der Awaken-Phase nicht bereit.',
    enterReady: true,
    enterReadyAuraAll: (state, src, card) => EE().isUnit(card) && card.id !== src.id && (src.zone === 'base' || /^bf/.test(src.zone)),
    noAwakenReady: (state, src, u) => src.zone === 'base' || /^bf/.test(src.zone),
    triggers: [{ on: 'play', text: 'Played: ready all enemy units.',
      resolve(c) { const us = c.E.unitsOnBoard(c.state).filter(u => u.controller !== c.controller && u.exhausted); for (const u of us) c.E.readyCard(c.state, u, c.controller); if (us.length) c.log('readies all enemy units.'); } }] });

  // rad-020 Mordekaiser, Twice Slain: Einmal je Zug, wenn ich sterben wuerde, darfst du eine andere eigene Einheit toeten, um mich zu heilen, zu erschoepfen und zurueckzurufen.
  define('rad-020', { textDe: 'Accelerate. Assault 3. Einmal pro Zug: Würde ich sterben, darfst du stattdessen eine eigene Einheit töten, um mich zu heilen, zu erschöpfen und zurückzurufen.',
    replaceDeathSelf: true,
    replaceDeath: (state, src, card, phase, chosen) => {
      const E = EE(); if (card !== src || E.turnFlag(state, 'mord:' + src.id)) return false;
      const cands = E.unitsOnBoard(state).filter(u => u.controller === src.controller && u.id !== src.id).map(u => u.id); if (!cands.length) return false;
      if (phase !== 'apply') return { ask: 'Mordekaiser: kill another friendly unit to heal, exhaust and recall him (instead of dying)?', askCards: { prompt: 'Mordekaiser: which friendly unit is killed?', candidates: cands, min: 1, max: 1 } };
      const v = E.getCard(state, (chosen || [])[0]); if (!v || v.controller !== src.controller || v === src) return false;
      E.setTurnFlag(state, 'mord:' + src.id, 1); E.kill(state, v); E.saveFromDeath(state, card, 'Mordekaiser, Twice Slain'); return true;
    } });

  // rad-022 Whirling Twirligig: drei aktivierte Faehigkeiten (Gold / Recruit / Mech).
  define('rad-022', { textDe: 'Erschöpfen: Spiele ein Gold-Gear-Token erschöpft. Töte ein eigenes Gear, erschöpfen: Spiele einen 1-Macht-Recruit. Töte eine eigene Einheit, erschöpfen: Spiele einen 3-Macht-Mech.',
    activated: [{ text: 'Exhaust: play a Gold token exhausted.', cost: { exhaust: true }, resolve(c) { c.E.playGold(c.state, c.controller, 1); c.log('plays a Gold (exhausted).'); } },
      { text: 'Kill a friendly gear, exhaust: play a Recruit token.', cost: { exhaust: true },
        targets: [{ key: 'sac', cost: true, costAction: 'kill', min: 1, max: 1, prompt: 'Whirling Twirligig: kill a friendly gear (cost).', cand: c => ids(c.E.gearOnBoard(c.state).filter(g => g.controller === c.controller)) }],
        resolve(c) { c.E.createToken(c.state, c.controller, 'recruit', 'base', { played: true }); c.log('plays a Recruit token.'); } },
      { text: 'Kill a friendly unit, exhaust: play a Mech token.', cost: { exhaust: true },
        targets: [{ key: 'sac', cost: true, costAction: 'kill', min: 1, max: 1, prompt: 'Whirling Twirligig: kill a friendly unit (cost).', cand: c => ids(mineUnits(c)) }],
        resolve(c) { c.E.createToken(c.state, c.controller, 'mech', 'base', { played: true }); c.log('plays a Mech token.'); } }] });

  // rad-023 Ziggs, Short-Fused: Beim Spielen ein Bomb-Token an ein Battlefield; Faehigkeiten eigener Gear verursachen 1 Bonusschaden.
  define('rad-023', { textDe: 'Wenn du mich spielst, spiele einen Bomb-Gear-Token an ein Battlefield. Fähigkeiten eigener Gear verursachen 1 Bonusschaden.',
    bonusDamage: (state, src, info) => (info.kind === 'ability' && info.controller === src.controller && info.sourceDef && defs[info.sourceDef].type === 'gear' ? 1 : 0),
    triggers: [{ on: 'play', text: 'Played: Bomb token to a battlefield.', targets: [H.pickBf({ prompt: 'Ziggs: at which battlefield does the Bomb go?', verb: 'Bomb at' })],
      steps: [
        c => { const bf = c.bfPick('bf'); if (bf && c.E.createToken(c.state, c.controller, 'bomb', bf, { played: true, ready: true })) c.log('plays a Bomb token to ' + c.E.bfName(c.state, bf) + '.'); }] }] });

  // rad-026 Entrenched Boar: Ich darf bereit ins Spiel kommen; dann kann ich mich in diesem Zug nicht bewegen.
  define('rad-026', { textDe: 'Ich darf bereit ins Spiel kommen. Wenn ja, kann ich mich in diesem Zug nicht bewegen.',
    triggers: [{ on: 'play', text: 'Played: enter ready (then it cannot move)?', condition: c => !!c.card && c.card.exhausted,
      steps: [c => c.askMay({ key: 'r', prompt: 'Entrenched Boar: enter ready? (Then it cannot move this turn.)' }),
        c => { if (!c.yes('r') || !c.card) return; c.card.exhausted = false; c.E.addMod(c.card, { cantMove: true, until: 'endOfTurn' }); c.log(nm(c, c.card) + ' enters ready and cannot move.'); }] }] });

  // rad-038 Ahri, Confident: Disarm (Rohtext). Verringerst du die Macht einer gegnerischen Einheit HIER um 1+, erhalte ich +1 Macht in diesem Zug.
  define('rad-038', { textDe: 'Disarm. Wenn du die Macht einer gegnerischen Einheit hier um 1 oder mehr verringerst, erhalte ich +1 Macht in diesem Zug.',
    triggers: [{ on: 'mightReduced', who: 'you', text: 'Might of an enemy unit here reduced: +1 Might.',
      condition: c => !!c.card && c.card.zone !== 'base' && c.ev.by === c.controller && c.ev.targetCtrl !== c.controller && c.ev.bf === c.card.zone && c.ev.n >= 1,
      resolve(c) { if (c.card) { c.E.addMod(c.card, { might: 1, until: 'endOfTurn' }); c.log('gets +1 Might this turn.'); } } }] });

  // rad-041 Hush: Kontere einen Zauber mit Power-Kosten [A][A] oder mehr.
  define('rad-041', { textDe: 'Reaction. Kontere einen Zauber mit Power-Kosten von 2 oder mehr.',
    targets: [{ key: 'spell', prompt: 'Hush: choose a spell with Power cost 2 or more.', min: 1, max: 1,
      cand: c => c.E.spellItems(c.state).filter(it => it.cardId !== c.cardId && (defs[it.card.defId].power || 0) >= 2).map(it => it.cardId) }],
    resolve(c) { const id = c.t('spell')[0]; if (id && c.E.counterSpell(c.state, id)) c.log('counters a spell.'); } });

  // rad-047 Fanfare: Die naechsten drei Male, wenn du in diesem Zug eine Einheit spielst, ziehe 1.
  define('rad-047', { textDe: 'Die nächsten drei Male, wenn du in diesem Zug eine Einheit spielst, ziehe 1.',
    resolve(c) { c.E.addPlMod(c.state, c.controller, { type: 'unitPlayDraw', n: 3 }); c.log('draws 1 card for each of the next three units played this turn.'); } });

  // rad-049 Industrious Mechsmith: Beim Spielen einen 3-Macht-Mech-Token hier spielen.
  define('rad-049', { textDe: 'Wenn du mich spielst, spiele einen 3-Macht-Mech-Token hier.',
    triggers: [{ on: 'play', text: 'Played: Mech token here.', resolve(c) { if (c.E.createToken(c.state, c.controller, 'mech', c.ev.to, { played: true })) c.log('plays a Mech token.'); } }] });

  // rad-062 Gravity Field (Deploy): Gegner zahlen [1][A], um Einheiten hierher zu bewegen. Deathknell: ziehe 1.
  define('rad-062', { textDe: 'Deploy. Gegner müssen [1][A] zahlen, um eine oder mehrere Einheiten hierher zu bewegen. Deathknell: Ziehe 1.',
    moveCostAura: (state, src, p, unitIds, to) => (src.controller !== p && /^bf/.test(src.zone) && to === src.zone ? { energy: 1, any: 1 } : null),
    triggers: [{ on: 'death', deathknell: true, text: 'Deathknell: Draw 1.', resolve(c) { c.draw(1); } }] });

  // rad-063 Kai'Sa, Rebel: Disarm; solange ich in einem Showdown bin, haben deine Zauber Reaction.
  define('rad-063', { textDe: 'Disarm. Solange ich in einem Showdown bin, haben deine Zauber Reaction.',
    handGrants: (state, src, card) => (state.showdown && /^bf/.test(src.zone) && state.showdown.bf === src.zone && defs[card.defId].type === 'spell' && card.owner === src.controller ? ['Reaction'] : []) });

  // rad-065 Seraphine, Inspiring: Disarm 2; einmal je Zug, wenn du drei oder mehr eigene Einheiten gleichzeitig erschoepfst, darfst du 1 ziehen.
  define('rad-065', { textDe: 'Disarm 2. Einmal pro Zug: Wenn du drei oder mehr eigene Einheiten gleichzeitig erschöpfst, darfst du 1 ziehen.',
    triggers: [{ on: 'exhaustedBatch', who: 'you', oncePerTurn: true, text: 'Three or more units exhausted: draw 1?', condition: c => c.ev.n >= 3,
      steps: [c => c.askMay({ key: 'd', prompt: 'Seraphine: draw 1 card?' }), c => { if (c.yes('d')) c.draw(1); }] }] });

  // rad-068 Orianna, Mechanical Marvel: Einmal je Zug, solange ich an einem Battlefield bin, kostet ein Gear [1][A] weniger.
  define('rad-068', { textDe: 'Einmal pro Zug, solange ich an einem Battlefield bin: Ein Gear kostet [1][A] weniger.',
    costAura: (state, src, p, card) => (/^bf/.test(src.zone) && (defs[card.defId].type === 'gear' || defs[card.defId].alsoGear) ? { energy: -1, any: -1, min: 0, oncePerTurn: true } : null) });

  // rad-070 Hold 'Em: Kostet [2] weniger, wenn du in diesem Zug eine Einheit oder ein Gear an ein Battlefield gespielt hast. Gib einer Einheit +3 Macht diesen Zug.
  define('rad-070', { textDe: 'Aktion. Kostet [2] weniger, wenn du in diesem Zug eine Einheit oder ein Gear an ein Battlefield gespielt hast. Eine Einheit erhält +3 Macht in diesem Zug.',
    costMod: c => (c.E.playedToBf(c.state, c.controller) > 0 ? { energy: -2 } : null),
    targets: [H.unitAny(1, 'Hold \'Em: choose a unit (+3 Might this turn).')],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: 3, until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' +3 Might (this turn).'); } } });

  // rad-091 Jarvan IV, Martial Paragon: Eigene Gear mit Deploy haben Action; Eroberung: ist hier ein eigenes Deploy-Gear, channele 1 Rune erschoepft.
  define('rad-091', { textDe: 'Deine Gear mit Deploy haben Aktion. Wenn ich erobere und hier ein eigenes Gear mit Deploy ist, channele 1 Rune erschöpft.',
    handGrants: (state, src, card) => (card.owner === src.controller && defs[card.defId].type === 'gear' && defs[card.defId].keywords.Deploy ? ['Action'] : []),
    triggers: [{ on: 'conquer', text: 'Conquered: Deploy gear here - channel 1 Rune exhausted.',
      condition: c => !!c.card && c.E.gearAtZone(c.state, c.card.zone).some(g => g.controller === c.controller && isDeployGear(g)),
      resolve(c) { c.E.channel(c.state, c.controller, 1, true); } }] });

  // rad-092 Seraphic Wyvern: Wuerdest du Runen channeln, channele stattdessen so viele Runen plus 1 erschoepfte Rune.
  define('rad-092', { textDe: 'Würdest du Runen channeln, channele stattdessen so viele Runen plus 1 erschöpfte Rune.',
    channelExtra: (state, src, p, n, exhausted) => (src.controller === p && (src.zone === 'base' || /^bf/.test(src.zone)) ? { extraExhausted: 1 } : null) });

  // rad-104 Pitiless Stalker: Erschoepfen: Betaeube eine gegnerische Einheit.
  define('rad-104', { textDe: 'Erschöpfen: Betäube eine gegnerische Einheit.',
    activated: [{ text: 'Exhaust: Stun an enemy unit.', cost: { exhaust: true }, targets: [enemyUnitSpec('Pitiless Stalker: choose an enemy unit (Stun).')],
      resolve(c) { const u = c.tc('foe')[0]; if (u) { c.E.stunCard(c.state, u, c.controller); c.log('stuns ' + nm(c, u) + '.'); } } }] });

  // rad-121 One-Two Punch: Buffe eine eigene Einheit und betaeube eine gegnerische Einheit.
  define('rad-121', { textDe: 'Aktion. Buffe eine eigene Einheit und betäube eine gegnerische Einheit.',
    targets: [H.friendlyUnit, enemyUnitSpec('One-Two Punch: choose an enemy unit (Stun).')],
    resolve(c) { const f = c.tc('unit')[0], e = c.tc('foe')[0]; if (f) { c.E.buffCard(c.state, f, c.controller); c.log('buffed ' + nm(c, f) + '.'); } if (e) { c.E.stunCard(c.state, e, c.controller); c.log('stuns ' + nm(c, e) + '.'); } } });

  // rad-123 Protector's Shield: Quick-Draw und Equip [1] (reine Datenkarte).
  define('rad-123', { textDe: 'Quick-Draw. Equip [1]. +1 Macht.' });

  // rad-132 Heimerdinger, Academy Instructor: Wuerdest du eine Token-Einheit spielen, waehrend ich an einem Battlefield bin, darfst du stattdessen einen 3-Macht-Mech an denselben Ort spielen.
  define('rad-132', { textDe: 'Würdest du, während ich an einem Battlefield bin, eine Token-Einheit an einen Ort spielen, darfst du stattdessen einen 3-Macht-Mech-Token an denselben Ort spielen.',
    replaceToken: (state, src, p, tokenDefId, loc) => (tokenDefId !== 'mech' && /^bf/.test(src.zone) ? { ask: 'Heimerdinger: play a 3-Might Mech token to the same location instead of the token?', defId: 'mech' } : null) });

  // rad-134 Raucous Anthem: Mache deine Einheiten bereit und gib ihnen +3 Macht in diesem Zug.
  define('rad-134', { textDe: 'Mache deine Einheiten bereit und gib ihnen +3 Macht in diesem Zug.',
    resolve(c) { for (const u of mineUnits(c)) { c.E.readyCard(c.state, u, c.controller); c.E.addMod(u, { might: 3, until: 'endOfTurn' }); } c.log('readies their units and gives them +3 Might this turn.'); } });

  // rad-162 Firelights' Hideout (Battlefield): Wenn du hier eroberst, hat die naechste Einheit, die du in diesem Zug spielst, Accelerate.
  define('rad-162', { textDe: 'Wenn du hier eroberst, hat die nächste Einheit, die du in diesem Zug spielst, Accelerate.',
    triggers: [{ on: 'conquer', who: 'you', here: true, text: 'Conquered here: the next unit has Accelerate.', resolve(c) { c.E.addPlMod(c.state, c.controller, { type: 'grantAccelerate', next: true }); c.log('The next unit this turn has Accelerate.'); } }] });

  // rad-163 Hunters' Circle (Battlefield): Fuer jeden Spieler kostet die erste Einheit/das erste Gear, das er in seinem Zug HIER spielt, [1] weniger.
  define('rad-163', { textDe: 'Für jeden Spieler kostet die erste Einheit oder das erste Gear, das er in seinem Zug hier spielt, [1] weniger.',
    allCostAura: (state, src, p, card, o) => (o && o.to === src.zone && state.active === p && (defs[card.defId].type === 'unit' || defs[card.defId].type === 'gear') && EE().playedToBf(state, p, src.zone) === 0 ? { energy: -1 } : null) });

  // rad-152 Encore: "Choose two" = zwei VERSCHIEDENE Modi in gedruckter Reihenfolge. Umsetzung ohne neue Engine: die sechs moeglichen Paare sind sechs Modi der vorhandenen "Choose one"-Wahl (Ziele je Teilmodus, Effekte in gedruckter Reihenfolge).
  const ENC = [
    { name: '2 damage to a unit', targets: [{ key: 'dmg', prompt: 'Encore: choose a unit (2 damage).', min: 1, max: 1, cand: c => ids(c.E.unitsOnBoard(c.state)) }],
      run(c) { const u = c.tc('dmg')[0]; if (u) c.damage(u, 2); } },
    { name: 'two Recruit tokens', targets: [], run(c) { for (let i = 0; i < 2; i++) c.E.createToken(c.state, c.controller, 'recruit', 'base', { played: true }); c.log('plays two Recruit tokens.'); } },
    { name: 'up to two units get +1 Might', targets: [{ key: 'pump', prompt: 'Encore: choose up to two units (+1 Might this turn).', min: 0, max: 2, cand: c => ids(c.E.unitsOnBoard(c.state)) }],
      run(c) { for (const u of c.tc('pump')) { c.E.addMod(u, { might: 1, until: 'endOfTurn' }); } if (c.t('pump').length) c.log('gives units +1 Might this turn.'); } },
    { name: 'look at the top 2 cards, draw 1, recycle 1', targets: [],
      steps: [c => { const top = c.E.lookTop(c.state, c.controller, 2); c.mem.ids = top.map(x => x.id); if (top.length) c.askCards({ key: 'pick', prompt: 'Encore: choose the card for your hand (the other is recycled).', candidates: c.mem.ids, min: 1, max: 1, cards: top.map(x => ({ id: x.id, defId: x.defId })) }); },
        c => { for (const id of c.mem.ids || []) { const k = c.E.getCard(c.state, id); if (!k || k.zone !== 'deck') continue; if ((c.mem.pick || [])[0] === id) { c.E.moveToHand(c.state, k); c.log('draws a card.'); } else c.E.recycleCard(c.state, k); } }] }];
  const encModes = []; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
    const a = ENC[i], b = ENC[j], m = { text: a.name + ' and ' + b.name, targets: a.targets.concat(b.targets) };
    if (b.steps) m.steps = [c => a.run(c)].concat(b.steps); else m.resolve = c => { a.run(c); b.run(c); };
    encModes.push(m);
  }
  define('rad-152', { textDe: 'Wähle zwei: 2 Schaden an eine Einheit; spiele zwei Recruit-Token; bis zu zwei Einheiten erhalten je +1 Macht; sieh dir die obersten 2 Karten an, ziehe 1, recycele die andere.', modes: encModes });

  // rad-154 Last Caress: Die naechste Einheit, die du in diesem Zug spielst (auch aus Hidden), darf auf ein beliebiges Battlefield; beim Spielen buffe sie.
  define('rad-154', { textDe: 'Reaction. Die nächste Einheit, die du in diesem Zug spielst (auch verdeckt), kann an ein beliebiges Battlefield gespielt werden. Wenn du sie spielst, buffe sie.',
    resolve(c) { c.E.addPlMod(c.state, c.controller, { type: 'nextUnitAnyBf', buff: true }); c.log('The next unit this turn can be played to any battlefield and is Buffed.'); } });

  // rad-151 Seraphine, Starry-Eyed Songstress (Legende): Als Zusatzkosten fuer einen Zauber darfst du mich und drei eigene Einheiten erschoepfen, um die Kosten um [2] zu senken.
  define('rad-151', { textDe: 'Als Zusatzkosten für einen Zauber darfst du mich und drei eigene Einheiten erschöpfen, um dessen Kosten um [2] zu senken.',
    grantsExtraCost: (state, src, p, card) => {
      if (src.zone !== 'legend' || src.exhausted) return null;
      const E = EE(), us = E.unitsOnBoard(state).filter(u => u.controller === p && !u.exhausted); if (us.length < 3) return null;
      return { key: 'xc' + src.id, prompt: 'Seraphine: exhaust her and three ready friendly units to reduce the spell cost by [2]? (No selection = no.)', max: 4,
        cand: c => [src.id].concat(us.map(u => u.id)), valid: (c, chosen) => chosen.length === 0 || (chosen.length === 4 && chosen.indexOf(src.id) >= 0),
        reduce: (k) => (k && k.zone === 'legend' ? { energy: 2 } : 0) };
    } });

  // rad-140 Chronobreak: Als Zusatzkosten zahlst du beliebig viel Power (X). Verbanne X eigene Einheiten, dann spielt jeder Besitzer seine Einheit zum selben Ort oder in seine Basis zurueck (ohne Kosten, Reihenfolge nach Wahl).
  const RP = { ignoreEnergy: true, ignorePower: true };
  define('rad-140', { textDe: 'Als Zusatzkosten zahle beliebig viel Power (X). Verbanne X eigene Einheiten, dann spielt ihr Besitzer jede zum selben Ort oder in seine Basis zurück, ohne ihre Kosten (Reihenfolge nach deiner Wahl).',
    xPower: { max: (state, p) => EE().unitsOnBoard(state).filter(u => u.controller === p).length },
    steps: [c => { const x = c.choices._x ? Number(c.choices._x[0]) : 0, us = mineUnits(c).map(u => u.id), n = Math.min(x, us.length); c.mem.n = n; if (n > 0) c.askCards({ key: 'sel', prompt: 'Chronobreak: Choose ' + n + ' friendly unit(s) to banish.', candidates: us, min: n, max: n }); },
      c => { c.mem.q = []; for (const id of (c.mem.sel || [])) { const u = c.E.getCard(c.state, id); if (!u || !(u.zone === 'base' || /^bf/.test(u.zone))) continue; const rec = { id: u.id, loc: u.zone, tok: !!u.token }; if (c.E.banish(c.state, u)) { c.log('banishes ' + nm(c, u) + '.'); if (!rec.tok) c.mem.q.push(rec); } }
        if (c.mem.q.length > 1) c.askCards({ key: 'next', prompt: 'Chronobreak: which unit is played back next?', candidates: c.mem.q.map(r => r.id), min: 1, max: 1 }); else if (c.mem.q.length === 1) c.mem.next = [c.mem.q[0].id]; },
      c => { if (!c.mem.q || !c.mem.q.length) return; const id = (c.mem.next || [c.mem.q[0].id])[0], i = Math.max(0, c.mem.q.findIndex(r => r.id === id)), rec = c.mem.q.splice(i, 1)[0], u = c.E.getCard(c.state, rec.id);
        if (u && u.zone === 'banished') { const own = u.owner, to = c.canPlay(u, Object.assign({ to: rec.loc, player: own }, RP)) ? rec.loc : 'base'; if (c.canPlay(u, Object.assign({ to, player: own }, RP))) { c.playFree(u, Object.assign({ to, player: own }, RP)); c.log('plays ' + nm(c, u) + ' back (' + (to === 'base' ? 'Base' : c.E.bfName(c.state, to)) + ').'); } }
        if (c.mem.q.length) { c.mem.next = undefined; if (c.mem.q.length > 1) c.askCards({ key: 'next', prompt: 'Chronobreak: which unit is played back next?', candidates: c.mem.q.map(r => r.id), min: 1, max: 1 }); else c.mem.next = [c.mem.q[0].id]; return 'repeat'; } }] });

  // rad-143 Mordekaiser, Iron Revenant (Legende): [Reaction] Verbanne eine Einheit oder ein Gear aus deinem Trash, erschoepfen: [Add] [A], nur zum Spielen von Einheiten oder Gear. (Mana-Faehigkeit)
  define('rad-143', { textDe: 'Reaction: Verbanne eine Einheit oder ein Gear aus deinem Trash, erschöpfen: Erhalte [A], nur zum Spielen von Einheiten oder Gear.',
    activated: [{ text: 'Banish a unit/gear from your trash, exhaust: [A] for units and gear only.', timing: 'reaction', cost: { exhaust: true }, mana: { any: 1, unitsOrGearOnly: true, noAuto: true },
      targets: [{ key: 'bn', cost: true, costAction: 'banish', min: 1, max: 1, prompt: 'Mordekaiser: banish a unit or gear from your trash (cost).', cand: c => c.me.trash.filter(x => defs[x.defId].type === 'unit' || defs[x.defId].type === 'gear').map(x => x.id) }] }] });

  // rad-145 Orianna, Lady of Clockwork (Legende): Zu Beginn deiner Main Phase darfst du [1] zahlen, um ein eigenes Gear zu waehlen. Es wird zur Einheit-Gear mit Macht = Energiekosten, bis du mit mir ein anderes waehlst.
  const oriGears = c => c.E.gearOnBoard(c.state).filter(g => g.controller === c.controller && defs[g.defId].type === 'gear' && !(g.unitGear && g.unitGear.src === c.src.id)).map(g => g.id);
  define('rad-145', { textDe: 'Zu Beginn deiner Main Phase darfst du [1] zahlen, um ein eigenes Gear zu wählen. Es wird zu einem Unit-Gear mit Macht gleich seinen Energiekosten, bis du mit mir ein anderes Gear wählst.',
    triggers: [{ on: 'startOfMain', who: 'you', text: 'Main Phase: pay [1] to turn a gear into a unit?', condition: c => c.canPay({ energy: 1 }) && oriGears(c).length > 0,
      steps: [c => c.askMay({ key: 'm', prompt: 'Orianna: pay [1] and turn a friendly gear into a unit?' }),
        c => { if (c.yes('m') && c.canPay({ energy: 1 })) c.askCards({ key: 'g', prompt: 'Orianna: choose a friendly gear (becomes a unit gear, Might = Energy cost).', candidates: oriGears(c), min: 1, max: 1 }); },
        c => { const g = c.E.getCard(c.state, (c.mem.g || [])[0]); if (!g || g.controller !== c.controller || !c.pay({ energy: 1 })) return;
          for (const o of c.E.gearOnBoard(c.state)) if (o.unitGear && o.unitGear.src === c.src.id) c.E.revertUnitGear(c.state, o);
          c.E.makeUnitGear(c.state, g, defs[g.defId].energy || 0, c.src.id); c.log('readies ' + nm(c, g) + ' to the unit (Might ' + (defs[g.defId].energy || 0) + ').'); }] }] });

  // rad-167 Neeko, Blending In: Ist Neeko im Deck, werden beim Spiel drei verschiedene weitere Legenden gewaehlt (deck.neekoLegends, sonst automatisch; pl.neeko). Beim Spielen: eine davon in die Legend Zone, solange ich auf dem Brett bin.
  define('rad-167', { neeko: true, textDe: 'Ist Neeko in deinem Deck, wähle drei verschiedene Legenden zusätzlich zu deiner Startlegende. Wenn du mich spielst, wähle eine davon und lege sie in deine Legend Zone, solange ich auf dem Brett bin.',
    triggers: [{ on: 'play', text: 'Played: put one of the chosen Legends into the Legend Zone.',
      condition: c => (c.me.neeko || []).some(id => !(c.me.extraLegends || []).some(x => x.defId === id)),
      steps: [c => { const av = (c.me.neeko || []).filter(id => !(c.me.extraLegends || []).some(x => x.defId === id)); c.mem.av = av; c.askOption({ key: 'l', prompt: 'Neeko: which Legend goes into the Legend Zone?', options: av.map(id => defs[id].name) }); },
        c => { const id = (c.mem.av || [])[c.mem.l || 0]; if (id && c.card) c.E.addExtraLegend(c.state, c.controller, id, c.card.id); }] },
      { on: 'leave', who: 'self', text: 'Neeko leaves the board: the Legend leaves the Legend Zone.', resolve(c) { c.E.removeExtraLegends(c.state, c.cardId); } }] });
})(typeof globalThis !== 'undefined' ? globalThis : this);
