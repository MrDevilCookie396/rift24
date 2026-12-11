(function (root) { const RB = root.RB = root.RB || {};
  // Unleashed (UNL): Restkarten aus dem Abschluss (Schritt 4); sie brauchten neue Engine-Hooks (docs/CARD_AUTHORING.md, "Hooks aus dem UNL-Abschluss").
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;
  const nm = (c, u) => c.E.cardName(u);
  const isBf = z => /^bf/.test(z || '');
  const TAGS4 = ['Bird', 'Cat', 'Dog', 'Poro'];
  const anyTag = (E, state, u, tags) => E.cardTags(state, u).some(t => tags.indexOf(t) >= 0);
  const enemyUnits = c => c.E.unitsOnBoard(c.state).filter(u => u.controller !== c.controller);
  const zoneName = (c, z) => z === 'base' ? 'Base' : c.E.bfName(c.state, z);
  const bfIds = c => c.state.battlefields.map(b => b.id);

  // ---------------- Fury ----------------
  define('unl-004', { textDe: 'Wenn du in diesem Zug für einen Zauber [4] oder mehr Energie bezahlt hast, habe ich +4 Macht.',
    mightMod: (state, src, t) => (t === src && EE().spentOnSpellThisTurn(state, src.controller) >= 4 ? 4 : 0) });
  define('unl-007', { textDe: 'Action. 3 Schaden an eine Einheit auf einem Battlefield. Würde sie in diesem Zug sterben, wird sie stattdessen verbannt.', targets: [unitAtBf],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; c.E.addMod(u, { banishOnDeath: true, until: 'endOfTurn' }); c.damage(u, 3); } });
  define('unl-013', { textDe: 'Hidden, Reaction. Wähle eine Einheit: aller Schaden an ihr wird in diesem Zug verdoppelt.', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { damageMult: 2, until: 'endOfTurn' }); c.log('doubles all damage to ' + nm(c, u) + ' (this turn).'); } } });
  define('unl-017', { textDe: 'Repeat: wirf 1 Karte ab. Eine Einheit erhält Assault 4 in diesem Zug.', repeat: false, repeatByCost: 'd',
    targets: [unitAny(1), { key: 'd', cost: true, costAction: 'discard', min: 0, max: 1, prompt: 'Square Up: discard a card to repeat the effect (Repeat)?', cand: c => ids(c.me.hand).filter(id => id !== c.cardId) }],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { keywords: ['Assault 4'], until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' Assault 4 (this turn).'); } } });
  define('unl-020', { textDe: '2 Schaden an eine Einheit. Ihr Kontrolleur darf diesen Zauber für [A] erneut spielen; dann +1 Bonusschaden für jedes Mal, das er diesen Zug Schaden verursacht hat.', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; const k = 'dg:' + c.cardId, n = (c.state.turnFlags && c.state.turnFlags[k]) || 0, owner = u.controller;
      const dealt = c.E.dealDamage(c.state, u, 2, { controller: c.controller, kind: 'spell', source: c.cardId, bonus: n });
      if (dealt > 0) c.E.setTurnFlag(c.state, k, n + 1);
      if (c.task) c.task.replay = { player: owner, cost: { energy: 0, power: 0, any: 1 }, prompt: 'Play Dancing Grenade again for [A]?' }; } });
  define('unl-025', { textDe: 'Legion: Du darfst mich für [3][C] aus dem Trash spielen.',
    altCost: (state, p, card) => (card.zone === 'trash' && state.players[p].playedThisTurn >= 1 ? { energy: 3, power: 1 } : null) });
  define('unl-029', { textDe: 'Accelerate. Deine Eroberungs-Effekte für das Erobern hier lösen einmal zusätzlich aus. Wenn ich erobere, buffe eine eigene Einheit.',
    extraConquer: (state, src, p, bf) => (src.zone === bf ? 1 : 0),
    triggers: [{ on: 'conquer', who: 'self', text: 'I conquer: Buff a friendly unit.', targets: [friendlyUnit], resolve(c) { const u = c.tc('unit')[0]; if (u && c.E.buffCard(c.state, u, c.controller)) c.log('buffed ' + nm(c, u) + '.'); } }] });

  // ---------------- Calm ----------------
  define('unl-037', { textDe: 'Ist in diesem Zug während deiner Beginning-Phase eine eigene Einheit gestorben, komme ich bereit ins Spiel.',
    entersReady: (state, p) => EE().turnFlag(state, 'diedBeginning:' + p) });
  define('unl-042', { textDe: 'Hidden, Action. Betäube eine Einheit. Hast du dies aus der Hand gespielt, ziehe 1.', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.stunCard(c.state, u, c.controller); c.log('stuns ' + nm(c, u) + '.'); } if (c.playedFrom === 'hand') c.draw(1); } });
  define('unl-050', { textDe: 'Wenn ich halte: zu Beginn deiner nächsten Main Phase darfst du eine gegnerische Einheit zu diesem Battlefield bewegen.',
    triggers: [
      { on: 'hold', who: 'self', text: 'I hold: at the start of your next Main Phase, move an enemy unit here.', resolve(c) { c.E.addDelayed(c.state, { at: 'startOfMain', player: c.controller, srcId: c.cardId, defId: c.defId, idx: 1, ev: { bf: c.ev.bf }, text: 'Iascylla: move an enemy unit to the battlefield' }); } },
      { on: 'startOfMainDelayed', who: 'you', text: 'Iascylla: move an enemy unit here?',
        targets: [{ key: 'unit', prompt: 'Iascylla: choose an enemy unit to move to this battlefield (optional).', min: 0, max: 1, cand: c => ids(enemyUnits(c).filter(u => u.zone !== (c.ev && c.ev.bf))) }],
        resolve(c) { const u = c.tc('unit')[0]; if (u && c.E.moveUnit(c.state, u, c.ev.bf)) c.log('moves ' + nm(c, u) + ' to ' + c.E.bfName(c.state, c.ev.bf) + '.'); } }] });
  define('unl-052', { textDe: 'Du darfst [C] als Zusatzkosten zahlen; dann betäube beim Spielen eine gegnerische Einheit. Wenn ich halte: das nächste Mal, dass du in diesem Zug eine Einheit spielst, mache sie bereit und buffe sie.',
    extraCost: { power: 1 },
    triggers: [
      { on: 'play', text: 'Additional cost paid: Stun an enemy unit.', condition: c => c.paid, targets: [{ key: 'unit', prompt: 'Choose an enemy unit (Stun).', min: 1, max: 1, cand: c => ids(enemyUnits(c)) }],
        resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.stunCard(c.state, u, c.controller); c.log('stuns ' + nm(c, u) + '.'); } } },
      { on: 'hold', who: 'self', text: 'I hold: the next unit played enters ready and is Buffed.', resolve(c) { c.E.addPlMod(c.state, c.controller, { type: 'enterReady', next: true }); c.E.addPlMod(c.state, c.controller, { type: 'enterBuff', next: true }); } }] });
  define('unl-053', { textDe: 'Wenn du mich spielst, ziehe 1. Deathknell: Der Gegner zeigt seine Hand; du darfst seine verdeckten Karten in diesem Zug ansehen. Erhalte 1 XP.',
    triggers: [
      { on: 'play', text: 'I am played: Draw 1.', resolve(c) { c.draw(1); } },
      { on: 'death', deathknell: true, text: 'I die: the opponent shows their hand, hidden cards are visible, 1 XP.', resolve(c) { c.E.revealHand(c.state, c.controller, c.oppIdx); c.E.addPlMod(c.state, c.controller, { type: 'seeFacedown' }); c.E.gainXP(c.state, c.controller, 1, 'Scuttle Crab'); } }] });
  define('unl-054', { textDe: 'Bewege beliebig viele gegnerische Einheiten (mit gleichem Kontrolleur, Gesamtmacht 8 oder weniger) an einen einzigen Ort.',
    targets: [{ key: 'units', prompt: 'Choose any number of enemy units (total Might 8 or less).', min: 0, max: 99, cand: c => ids(enemyUnits(c).filter(u => c.E.getMight(c.state, u) <= 8)),
      valid: (c, idl) => idl.reduce((s, id) => s + c.E.getMight(c.state, c.E.getCard(c.state, id)), 0) <= 8 },
      { key: '_dest', option: true, dest: true, min: 0, max: 1, prompt: 'Tricksy Tentacles: where are the units moved?', cand: c => (c.tc('units').length ? ['base'].concat(bfIds(c)) : []), label: H.zoneLabel,
        describe: (c, v, l) => 'Move ' + c.tc('units').map(u => c.E.cardName(u)).join(', ') + ' to ' + l }],
    steps: [c => { const us = c.tc('units'); if (!us.length) return; const z = (c.choices._dest || [])[0]; if (!z) return;
      for (const u of us) { const to = z === 'base' ? 'base' : z; if (u.zone !== to) c.E.moveUnit(c.state, u, to); } c.log('moves ' + us.length + ' enemy unit(s) to ' + zoneName(c, z) + '.'); }] });
  define('unl-058', { textDe: 'Wenn du eine Token-Einheit spielst, erhalte ich +1 Macht in diesem Zug. Deine Token-Einheiten haben Tank.',
    grants: (state, src, t) => (t.token && t.controller === src.controller && (t.zone === 'base' || /^bf/.test(t.zone)) ? ['Tank'] : []),
    triggers: [{ on: 'tokenPlayed', who: 'you', text: 'Token unit played: +1 Might.', condition: c => !!c.card, resolve(c) { if (c.card) c.E.addMod(c.card, { might: 1, until: 'endOfTurn' }); } }] });
  define('unl-060', { textDe: 'Ambush. Gegnerische Einheiten hier mit weniger Macht als ich verursachen keinen Kampfschaden. Wenn ich halte, ziehe 1.',
    suppressCombatDamage: (state, src, u) => isBf(src.zone) && u.zone === src.zone && u.controller !== src.controller && EE().getMight(state, u) < EE().getMight(state, src),
    triggers: [{ on: 'hold', who: 'self', text: 'I hold: Draw 1.', resolve(c) { c.draw(1); } }] });

  // ---------------- Mind ----------------
  define('unl-073', { textDe: '3 Schaden an eine gegnerische Einheit. Stirbt sie in diesem Zug, spiele ein Gold-Gear-Token erschöpft.',
    targets: [{ key: 'unit', prompt: 'Choose an enemy unit (3 damage).', min: 1, max: 1, cand: c => ids(enemyUnits(c)) }],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; c.E.addMod(u, { watchDeath: { kind: 'playGold', player: c.controller }, until: 'endOfTurn' }); c.damage(u, 3); } });
  define('unl-074', { textDe: 'Wenn du in einem Zug deine zweite Karte ziehst, gib einer eigenen Einheit +2 Macht in diesem Zug.',
    triggers: [{ on: 'draw', who: 'you', text: 'Second card drawn: a friendly unit gets +2 Might.', condition: c => c.ev.n === 2, targets: [friendlyUnit],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: 2, until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' +2 Might (this turn).'); } } }] });
  define('unl-079', { textDe: 'Wenn hier ein Showdown beginnt, darfst du [1] zahlen. Dann Predict, decke die oberste Karte deines Hauptdecks auf; ist es ein Zauber, ziehe sie.',
    triggers: [{ on: 'showdownStart', who: 'any', here: true, text: 'Showdown begins: pay [1] for Predict?', condition: c => c.canPay({ energy: 1 }),
      steps: [c => c.askMay({ key: 'm', prompt: 'Diana, Lunari: pay [1] (Predict and reveal)?' }), c => { if (c.yes('m') && c.pay({ energy: 1 })) c.mem.go = 1; }]
        .concat(H.predictSteps(1, 'p').map(s => c => (c.mem.go ? s(c) : undefined)))
        .concat([c => { if (!c.mem.go) return; const top = c.E.revealTop(c.state, c.controller, 1)[0]; if (top && defs[top.defId].type === 'spell') { c.draw(1); c.log('draws the revealed spell ' + nm(c, top) + '.'); } }]) }] });
  define('unl-084', { textDe: 'Wenn du mich spielst oder zu Beginn deiner Beginning-Phase, spiele einen bereiten 3-Macht-Sprite-Token mit Temporary in deine Basis.',
    triggers: [
      { on: 'play', text: 'I am played: ready Sprite token.', resolve(c) { c.E.createToken(c.state, c.controller, 'sprite', 'base', { ready: true, played: true }); } },
      { on: 'beginning', who: 'you', text: 'Beginning Phase: ready Sprite token.', condition: c => !!c.card, resolve(c) { c.E.createToken(c.state, c.controller, 'sprite', 'base', { ready: true, played: true }); } }] });
  define('unl-085', { textDe: 'Reaction. Temporary. Wenn ein Gegner punktet, ziehe 1.',
    triggers: [{ on: 'scored', who: 'opp', text: 'Opponent scores: Draw 1.', resolve(c) { c.draw(1); } }] });
  define('unl-086', { textDe: 'Einmal je Zug: Würdest du, während ich an einem Battlefield bin, eine Token-Einheit spielen, darfst du diesen Token und eine zusätzliche Kopie spielen.',
    replaceToken: (state, src) => (isBf(src.zone) ? 'Zilean: play the token and an additional copy?' : null) });
  define('unl-087', { textDe: 'Shield 2. Deine Halte-Effekte für das Halten hier lösen einmal zusätzlich aus. Wenn ich halte, füge zu Beginn deiner nächsten Main Phase [A] hinzu.',
    extraHold: (state, src, p, bf) => (src.zone === bf ? 1 : 0),
    triggers: [
      { on: 'hold', who: 'self', text: 'I hold: at the start of your next Main Phase, add [A].', resolve(c) { c.E.addDelayed(c.state, { at: 'startOfMain', player: c.controller, srcId: c.cardId, defId: c.defId, idx: 1, ev: {}, text: 'Blue Sentinel: add [A]' }); } },
      { on: 'startOfMainDelayed', who: 'you', text: 'Blue Sentinel: add [A].', resolve(c) { c.E.addMana(c.state, c.controller, { any: 1 }); c.log('adds [A].'); } }] });
  define('unl-089', { textDe: 'Vision. Hast du in diesem Zug für einen Zauber [4] oder mehr Energie bezahlt, darfst du mich für [C] spielen.',
    altCost: (state, p, card) => (card.zone !== 'trash' && EE().spentOnSpellThisTurn(state, p) >= 4 ? { energy: 0, power: 1 } : null) });
  define('unl-090', { textDe: 'Backline. Deine Temporary-Effekte an meinem Battlefield lösen nicht aus.',
    suppressTemporary: (state, src, u) => isBf(src.zone) && u.zone === src.zone && u.controller === src.controller });

  // ---------------- Body ----------------
  define('unl-111', { textDe: 'Ich kann nicht in die Basis ziehen.', cantMoveToBase: true });
  const loneEnemyBfs = (state, p) => state.battlefields.filter(b => b.units.length === 1 && b.units[0].controller !== p).map(b => b.id);
  define('unl-117', { textDe: 'Hunt 2. Ich kann auf ein besetztes Battlefield gespielt werden, wenn dort eine gegnerische Einheit allein ist. Das gilt auch für deine anderen Einheiten.',
    extraDest: (state, p) => loneEnemyBfs(state, p), playDestAura: (state, src, p) => loneEnemyBfs(state, p) });
  define('unl-118', { textDe: 'Jeder Schaden von dir reicht, um gegnerische Einheiten zu töten. Wenn du mich spielst, wähle bis zu eine gegnerische Einheit an jedem Ort: 1 Schaden.',
    damageKills: (state, src, target, o) => o.controller === src.controller && target.controller !== src.controller,
    triggers: [{ on: 'play', text: 'I am played: 1 damage to up to one enemy unit at each location.',
      targets: ['bf0', 'bf1', 'bf2', 'base'].map(z => ({ key: 'z_' + z, prompt: 'Choose up to one enemy unit at ' + (z === 'base' ? 'the base' : 'Battlefield ' + z) + ' (1 damage).', min: 0, max: 1, cand: c => ids(c.E.unitsAtZone(c.state, z).filter(u => u.controller !== c.controller)) })),
      resolve(c) { for (const z of ['bf0', 'bf1', 'bf2', 'base']) for (const u of c.tc('z_' + z)) c.damage(u, 1); } }] });

  // ---------------- Chaos ----------------
  define('unl-122', { textDe: 'Hast du in diesem Zug einen Zauber gespielt, darfst du [C] als Zusatzkosten zahlen; dann komme ich bereit ins Spiel.', extraCost: { power: 1 }, readyIfExtra: true,
    extraCostOk: (state, p) => !!(state.players[p].playedBy && state.players[p].playedBy.spell > 0) });
  define('unl-133', { textDe: 'Wenn du dies spielst, darfst du eine gegnerische Einheit bewegen. Wenn du eine gegnerische Einheit bewegst, darfst du dies erschöpfen, um sie zu betäuben.',
    triggers: [
      { on: 'play', text: 'I am played: move an enemy unit?', targets: [{ key: 'unit', prompt: 'Choose an enemy unit to move (optional).', min: 0, max: 1, cand: c => ids(enemyUnits(c)) }, H.pickDest('unit', (c, u) => ['base'].concat(bfIds(c)).filter(z => z !== u.zone), { prompt: 'Blast Cone: Where is the unit moved?', min: 0 })],
        steps: [c => { const u = c.tc('unit')[0], z = (c.choices._dest || [])[0]; if (u && z && u.zone !== z && c.E.moveUnit(c.state, u, z, { by: c.controller })) c.log('moves ' + nm(c, u) + ' to ' + zoneName(c, z) + '.'); }] },
      { on: 'move', who: 'any', text: 'You move an enemy unit: exhaust to Stun it?', condition: c => !!c.card && !c.card.exhausted && c.ev.by === c.controller && c.ev.player !== c.controller,
        steps: [c => c.askMay({ key: 'm', prompt: 'Blast Cone: exhaust to Stun the moved unit?' }), c => { const u = c.E.getCard(c.state, c.ev.cardId); if (c.yes('m') && c.card && !c.card.exhausted && u) { c.E.exhaust(c.card); c.E.stunCard(c.state, u, c.controller); c.log('stuns ' + nm(c, u) + '.'); } }] }] });
  const allTags = () => { const s = {}; for (const d of Object.values(defs)) if (d.type === 'unit' || d.type === 'token') for (const t of (d.tags || [])) s[t] = 1; return Object.keys(s).sort(); };
  define('unl-138', { textDe: 'Wenn du dies spielst, nenne einen Tag. Erschöpfen: Eine Einheit mit dem genannten Tag erhält -2 Macht in diesem Zug.',
    triggers: [{ on: 'play', text: 'I am played: name a tag.', condition: c => !!c.card,
      steps: [c => { const t = allTags(); c.mem.tags = t; c.askOption({ key: 't', prompt: 'The List: name a tag.', options: t }); }, c => { const t = (c.mem.tags || [])[c.mem.t || 0]; if (c.card && t) { c.card.named = t; c.log('names the tag ' + t + '.'); } }] }],
    activated: [{ text: 'Exhaust: a unit with the named tag gets -2 Might this turn.', cost: { exhaust: true }, condition: c => !!(c.card && c.card.named),
      targets: [{ key: 'unit', prompt: 'Choose a unit with the named tag (-2 Might).', min: 1, max: 1, cand: c => ids(c.E.unitsOnBoard(c.state).filter(u => c.card && c.card.named && c.E.cardTags(c.state, u).indexOf(c.card.named) >= 0)) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: -2, until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' -2 Might (this turn).'); } } }] });
  define('unl-140', { textDe: 'Du darfst 5 XP als Zusatzkosten ausgeben. Wähle eine gegnerische Einheit auf einem Battlefield mit Macht 3 oder weniger (bei Zusatzkosten: beliebig). Übernimm sie, erschöpfe sie und rufe sie zurück.', extraCost: { xp: 5 },
    targets: [{ key: 'unit', prompt: 'Choose an enemy unit at a battlefield.', min: 1, max: 1, cand: c => ids(atBf(enemyUnits(c)).filter(u => c.paid || c.E.getMight(c.state, u) <= 3)) }],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; if (c.E.takeControl(c.state, u, c.controller)) { u.exhausted = true; c.E.recall(c.state, u); c.log('takes control of ' + nm(c, u) + ', exhausts it and recalls it.'); } } });
  define('unl-144', { textDe: 'Ich kann nicht bereit gemacht werden. [C]: Bewege mich zu einem besetzten gegnerischen Battlefield, wenn meine Macht größer ist als die Gesamtmacht der gegnerischen Einheiten dort.', cantBeReadied: true,
    activated: [{ text: '[C]: move to an enemy-occupied battlefield if my Might is greater.', cost: { power: 1, domains: ['Chaos'] },
      condition: c => !!c.card && maduliBfs(c).length > 0,
      targets: [H.pickBf({ prompt: 'Maduli: move to which battlefield?', verb: 'Move to', cands: maduliBfs })],
      steps: [
        c => { const b = H.chosenBf(c, '_bf'); if (b && c.card && maduliBfs(c).indexOf(b) >= 0 && c.E.moveUnit(c.state, c.card, b, {})) c.log('moves to ' + c.E.bfName(c.state, b) + '.'); }] }] });
  function maduliBfs(c) { const u = c.card; if (!u) return []; const m = c.E.getMight(c.state, u);
    return c.state.battlefields.filter(b => b.id !== u.zone && b.units.some(x => x.controller !== c.controller) && m > b.units.filter(x => x.controller !== c.controller).reduce((s, x) => s + c.E.getMight(c.state, x), 0)).map(b => b.id); }
  define('unl-146', { textDe: 'Solange ich in einem Showdown bin, haben deine Zauber Repeat [2][C].',
    grantsRepeat: (state, src) => (state.showdown && src.zone === state.showdown.bf ? { energy: 2, power: 1 } : null) });
  define('unl-150', { textDe: 'Deflect. Spielt ein Gegner eine Einheit, während ich an einem Battlefield bin, betäube sie. Er kann sie in diesem Zug nicht bewegen.',
    triggers: ['played', 'tokenPlayed'].map(on => ({ on, who: 'opp', text: 'Opponent plays a unit: Stun it; it cannot be moved.', condition: c => !!c.card && isBf(c.card.zone) && c.ev.ctype === 'unit',
      resolve(c) { const u = c.E.getCard(c.state, c.ev.cardId); if (u && (u.zone === 'base' || isBf(u.zone))) { c.E.stunCard(c.state, u, c.controller); c.E.addMod(u, { cantMove: true, until: 'endOfTurn' }); c.log('stuns ' + nm(c, u) + ' (cannot be moved this turn).'); } } })) });

  // ---------------- Order ----------------
  define('unl-163', { textDe: 'Gegner müssen [A] für jede Einheit nach der ersten zahlen, um mehrere Einheiten gleichzeitig zu meinem Battlefield zu bewegen.',
    moveCostAura: (state, src, p, unitIds, to) => (src.controller !== p && isBf(src.zone) && to === src.zone && unitIds.length > 1 ? { any: unitIds.length - 1 } : null) });
  const sacTags = (c) => ids(friendly(c).filter(u => anyTag(c.E, c.state, u, TAGS4)));
  define('unl-166', { textDe: 'Ambush. Zusatzkosten: töte einen Bird, Cat, Dog oder Poro, den du kontrollierst. Du darfst mich zu dessen Battlefield spielen (auch ohne andere Einheiten dort).',
    extraDest: (state, p) => state.battlefields.filter(b => b.units.some(u => u.controller === p && anyTag(EE(), state, u, TAGS4))).map(b => b.id),
    targets: [{ key: 'sac', cost: true, costAction: 'kill', prompt: 'Stalking Wolf: kill a friendly Bird, Cat, Dog or Poro.', min: 1, max: 1,
      cand: c => { const bf = c.to && isBf(c.to) ? c.E.getBf(c.state, c.to) : null;
        return ids(friendly(c).filter(u => anyTag(c.E, c.state, u, TAGS4)).filter(u => !bf || bf.controller === c.controller || u.zone === c.to || bf.units.some(x => x.controller === c.controller && x !== u))); } }] });
  define('unl-168', { textDe: 'Kostet [2] weniger, wenn du einen Bird, Cat, Dog oder Poro wählst. Spiele eine Einheit mit Kosten höchstens [2] und höchstens [A] aus deinem Trash, ihre Kosten ignorierend.',
    targetCostMod: (state, p, card, targets) => { const u = EE().getCard(state, targets[0]); return u && anyTag(EE(), state, u, TAGS4) ? { energy: -2 } : null; },
    targets: [{ key: 'unit', prompt: 'Choose a unit in your trash (cost [2] and [A] or less).', min: 1, max: 1,
      cand: c => ids(c.me.trash.filter(u => { const d = defs[u.defId]; return d.type === 'unit' && (d.energy || 0) <= 2 && (d.power || 0) <= 1; })) }],
    steps: [c => { const u = c.tc('unit')[0]; if (!u || u.zone !== 'trash') return; const ds = c.E.unitDestinations(c.state, c.controller, u); c.mem.ds = ds;
        c.askOption({ key: 'd', prompt: 'Undying Loyalty: Where is ' + nm(c, u) + ' played?', options: ds.map(z => z === 'base' ? 'Base' : c.E.bfName(c.state, z)) }); },
      c => { const u = c.tc('unit')[0], to = (c.mem.ds || [])[c.mem.d || 0]; if (u && u.zone === 'trash' && to) c.playFree(u, { to, ignoreEnergy: true, ignorePower: true }); }] });
  define('unl-169', { textDe: 'Wenn du mich spielst, wähle einen Gegner. Er zeigt seine Hand; wähle eine gezeigte Karte und verbanne sie. Wenn er hält, kehrt sie auf seine Hand zurück (auch wenn ich nicht mehr im Spiel bin).',
    triggers: [{ on: 'play', text: 'I am played: the opponent shows their hand; banish a card.',
      steps: [c => { const hand = c.E.revealHand(c.state, c.controller, c.oppIdx); if (!hand.length) return;
          c.askCards({ key: 'k', prompt: 'Ashe: choose a card from the opponent\'s hand to banish.', candidates: hand.map(x => x.id), min: 1, max: 1, cards: hand.map(x => ({ id: x.id, defId: x.defId })) }); },
        c => { const k = c.E.getCard(c.state, (c.mem.k || [])[0]); if (k && k.zone === 'hand' && c.E.banish(c.state, k)) { c.E.addDelayed(c.state, { at: 'hold', player: c.oppIdx, kind: 'returnBanished', cardId: k.id }); c.log('banishes ' + nm(c, k) + ' (returns when the opponent holds).'); } }] }] });
  define('unl-170', { textDe: 'Du darfst eine eigene Einheit als Zusatzkosten töten: ich kosten dann [1] weniger je Energie und [C] weniger je Power ihrer Kosten. Ganking. Wenn ich angreife, muss der Verteidiger eine seiner Einheiten hier töten.',
    targets: [{ key: 'sac', cost: true, costAction: 'kill', prompt: 'Atakhan: kill a friendly unit (cost goes down)?', min: 0, max: 1, reduce: card => (card ? { energy: defs[card.defId].energy || 0, power: defs[card.defId].power || 0 } : null),
      cand: c => ids(friendly(c)) }],
    triggers: [{ on: 'attack', who: 'self', text: 'I attack: the defender must kill a unit here.',
      steps: [c => { const l = c.E.unitsAtZone(c.state, c.ev.bf).filter(u => u.controller !== c.controller); c.askCards({ key: 'k', player: c.oppIdx, prompt: 'Atakhan attacks: kill one of your units here.', candidates: l.map(u => u.id), min: 1, max: 1 }); },
        c => { const u = c.E.getCard(c.state, (c.mem.k || [])[0]); if (u) { c.E.kill(c.state, u); c.log('forces the defender to kill ' + nm(c, u) + '.'); } }] }] });
  define('unl-172', { textDe: 'Assault. Deathknell: Ziehe 1. Ist es deine Beginning-Phase, ziehe stattdessen 2.',
    triggers: [{ on: 'death', deathknell: true, text: 'I die: Draw 1 (2 in the Beginning Phase).', resolve(c) { c.draw(c.ev.beginning ? 2 : 1); } }] });
  define('unl-174', { textDe: 'Das erste Mal je Zug, dass während deiner Beginning-Phase eine eigene Einheit stirbt, muss jeder Gegner eine seiner Einheiten töten.',
    triggers: [{ on: 'death', who: 'you', oncePerTurn: true, text: 'Friendly unit dies in the Beginning Phase: the opponent kills a unit.', condition: c => !!c.ev.beginning && (c.ev.ctype === 'unit' || c.ev.ctype === 'token'),
      steps: [c => { const l = c.E.unitsOnBoard(c.state).filter(u => u.controller === c.oppIdx); c.askCards({ key: 'k', player: c.oppIdx, prompt: 'Shard of Undoing: kill one of your units.', candidates: l.map(u => u.id), min: 1, max: 1 }); },
        c => { const u = c.E.getCard(c.state, (c.mem.k || [])[0]); if (u) { c.E.kill(c.state, u); c.log('forces the opponent to move ' + nm(c, u) + '.'); } }] }] });
  define('unl-177', { textDe: 'Wenn du mich spielst, wähle Bird, Cat, Dog oder Poro: ich erhalte diesen Tag. Wenn ich erobere oder halte, erhalte 1 Punkt, wenn deine Einheiten zusammen alle Tags Bird, Cat, Dog und Poro haben.',
    triggers: [
      { on: 'play', text: 'I am played: choose a tag.', condition: c => !!c.card, steps: [c => c.askOption({ key: 't', prompt: 'Ivern: choose a tag.', options: TAGS4 }), c => { if (c.card) { c.E.addMod(c.card, { tag: TAGS4[c.mem.t || 0], until: 'permanent' }); c.log('gains the tag ' + TAGS4[c.mem.t || 0] + '.'); } }] },
      { on: 'conquer', who: 'self', text: 'I conquer: 1 point with all four tags.', condition: c => ivernAll(c), resolve(c) { if (ivernAll(c)) c.E.addPoints(c.state, c.controller, 1, 'Ivern'); } },
      { on: 'hold', who: 'self', text: 'I hold: 1 point with all four tags.', condition: c => ivernAll(c), resolve(c) { if (ivernAll(c)) c.E.addPoints(c.state, c.controller, 1, 'Ivern'); } }] });
  function ivernAll(c) { const tags = {}; for (const u of friendly(c)) for (const t of c.E.cardTags(c.state, u)) tags[t] = 1; return TAGS4.every(t => tags[t]); }

  // ---------------- Signature / Legende ----------------
  define('unl-186', { textDe: 'Töte eine Einheit auf einem Battlefield. Hatte sie Macht 3 oder weniger, darfst du dies für [A] aus deinem Trash spielen.', targets: [unitAtBf],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; const m = c.E.getMight(c.state, u); c.E.kill(c.state, u); if (m <= 3 && c.task) c.task.replay = { player: c.controller, cost: { energy: 0, power: 0, any: 1 }, prompt: 'Play Death from Below from your trash for [A]?' }; } });
  define('unl-188', { ...RB.EquipFx['unl-188'], textDe: 'Equip [3][A]; die Energiekosten sinken um die Macht der gewählten Einheit. +3 Macht.', equip: { energy: 3, any: 1 },
    equipCostMod: (state, host, ids_) => { const u = EE().getCard(state, ids_[0]); return u ? { energy: -EE().getMight(state, u) } : null; } });
  define('unl-197', { textDe: 'Reaction. Erschöpfen: Füge [1] hinzu. Gib diese Energie nur während Showdowns aus.',
    activated: [{ text: 'Reaction, Exhaust: add [1] (spendable only in showdowns).', timing: 'reaction', cost: { exhaust: true }, mana: { energy: 1, showdownOnly: true }, condition: c => !!c.state.showdown }] });
  define('unl-190', { textDe: 'Reaction. Kontere einen Zauber. Sein Kontrolleur kann in diesem Zug keine Zauber spielen.',
    targets: [{ key: 'spell', prompt: 'Choose a spell on the chain.', min: 1, max: 1, cand: c => c.E.spellItems(c.state).map(it => it.cardId) }],
    resolve(c) { const id = c.t('spell')[0]; if (!id) return; const it = c.E.spellItems(c.state).find(x => x.cardId === id); const who = it ? it.controller : null;
      if (c.E.counterSpell(c.state, id) && who !== null) { c.E.addPlMod(c.state, who, { type: 'noPlay', ctype: 'spell' }); c.log('counters the spell; its controller cannot play spells this turn.'); } } });
})(typeof globalThis !== 'undefined' ? globalThis : this);
