(function (root) { const RB = root.RB = root.RB || {};
  // Unleashed (UNL), Gruppe body. Jede Karte mit RB.Cards.define('unl-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md und docs/AGENT_BRIEF_CARDS.md.
  // Offene Karten: node tools/todo-cards.js UNL <Gruppe>   (Engine-Wuensche: test/requests/unl.body.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;   // Engine-Helfer fuer statische Hooks

  const isBf = z => z !== 'base' && z !== 'hand' && !!z;
  const allUnits = c => c.E.unitsOnBoard(c.state);

  // Concentrate: Draw 2. Level 6: kostet [2] weniger; Level 11: stattdessen [4] weniger.
  define('unl-091', { textDe: 'Ziehe 2. Level 6: kostet [2] weniger. Level 11: stattdessen [4] weniger.',
    costMod: c => (c.E.hasLevel(c.state, c.controller, 11) ? { energy: -4 } : c.E.hasLevel(c.state, c.controller, 6) ? { energy: -2 } : null),
    resolve(c) { c.draw(2); } });
  // Demacian Diplomat
  define('unl-092', { textDe: 'Wenn du mich spielst, erhalte 1 XP.',
    triggers: [{ on: 'play', text: 'I am played: 1 XP.', resolve(c) { c.E.gainXP(c.state, c.controller, 1, 'Demacian Diplomat'); } }] });
  // Dragonsoul Sage: [Reaction][>] [T]: [Add] [1] (Mana-Faehigkeit, Energie)
  define('unl-093', { textDe: 'Erschöpfen: Füge [1] hinzu (Reaction, nicht reagierbar).',
    activated: [{ text: 'Exhaust: add [1].', timing: 'reaction', cost: { exhaust: true }, mana: { energy: 1 } }] });
  // Gemhand Hunter: Hunt. Level 6: +1 Macht.
  define('unl-094', { textDe: 'Hunt. Level 6: +1 Macht.',
    mightMod: (state, src, t) => (t === src && H.hasLevel(state, src, 6) ? 1 : 0) });
  // Grim Resolve: Action. +3 Macht diesen Zug; gewinnt sie diesen Zug einen Kampf, erhalte 2 XP.
  define('unl-095', { textDe: 'Action. Eine eigene Einheit erhält +3 Macht in diesem Zug. Gewinnt sie in diesem Zug einen Kampf, erhalte 2 XP.',
    targets: [friendlyUnit],
    modTriggers: [{ on: 'winCombat', who: 'self', text: 'Grim Resolve: combat won, 2 XP.', resolve(c) { c.E.gainXP(c.state, c.controller, 2, 'Grim Resolve'); } }],
    resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.addMod(u, { might: 3, until: 'endOfTurn', trig: { defId: c.defId, idx: 0 } }); } });
  // Hunter's Machete: Equip [C], +2 Macht (reine Daten)
  define('unl-096', { ...RB.EquipFx['unl-096'], textDe: 'Equip [C]. +2 Macht.' });
  // Kinkou Initiate: Wenn du mich spielst, ziehe 1, wenn die Macht deiner anderen Einheiten zusammen 5+ ist.
  define('unl-097', { textDe: 'Wenn du mich spielst, ziehe 1, falls deine anderen Einheiten zusammen mindestens 5 Macht haben.',
    triggers: [{ on: 'play', text: 'I am played: Draw 1 if other units have a combined Might of 5+.',
      condition: c => c.E.unitsOnBoard(c.state).filter(u => u.controller === c.controller && u.id !== c.cardId).reduce((s, u) => s + c.E.getMight(c.state, u), 0) >= 5,
      resolve(c) { c.draw(1); } }] });
  // Targonian Visionary: Level 11: +4 Macht
  define('unl-098', { textDe: 'Level 11: +4 Macht.',
    mightMod: (state, src, t) => (t === src && H.hasLevel(state, src, 11) ? 4 : 0) });
  // Towering Combatant: Shield 2, Tank (Schluesselwoerter aus den Rohdaten)
  define('unl-099', { textDe: 'Shield 2 (+2 Macht als Verteidiger), Tank.' });
  // Voracious Gromp: Hunt 3
  define('unl-100', { textDe: 'Hunt 3.' });

  // Call to Battle: eigene Einheit zu einem eigenen Battlefield bewegen; dann bewegt der Gegner eine Einheit zum selben Battlefield.
  define('unl-101', { textDe: 'Bewege eine eigene Einheit zu einem Battlefield, das du kontrollierst. Dann bewegt der Gegner eine seiner Einheiten zum selben Battlefield.',
    targets: [{ key: 'unit', prompt: 'Choose a friendly unit.', min: 1, max: 1, cand: c => ids(H.mine(c)) },
      H.pickBf({ prompt: 'Call to Battle: to which battlefield?', verb: 'Move unit to', cands: c => c.state.battlefields.filter(b => b.controller === c.controller).map(b => b.id) })],
    steps: [
      c => { const u = c.tc('unit')[0], bf = H.chosenBf(c, '_bf'); if (!u || !bf) return; c.mem.dest = bf;
        if (u.zone !== bf) c.E.moveUnit(c.state, u, bf, {});
        const cands = allUnits(c).filter(x => x.controller === c.oppIdx && x.zone !== bf);
        if (cands.length) c.askCards({ key: 'foe', prompt: 'Call to Battle: Choose one of your units that moves to Battlefield ' + c.E.bfName(c.state, bf) + '.', candidates: ids(cands), min: 1, max: 1, player: c.oppIdx }); },
      c => { const f = (c.mem.foe || [])[0], bf = c.mem.dest; const u = f && c.E.getCard(c.state, f); if (u && bf && u.zone !== bf) { c.E.moveUnit(c.state, u, bf, {}); c.log('Opponent moves ' + c.E.cardName(u) + ' to ' + c.E.bfName(c.state, bf) + '.'); } }
    ] });

  // Disposal Order: Reaction. Waehle eins: bis zu 3 Karten aus gegnerischen Trashes recyceln / ziehe 1.
  define('unl-103', { textDe: 'Reaction. Wähle eins: Wähle bis zu 3 Karten aus gegnerischen Trashes, ihre Besitzer recyceln sie. Oder ziehe 1.',
    steps: [
      c => c.askOption({ key: 'm', prompt: 'Disposal Order: choose one.', options: ['Recycle up to 3 cards from enemy trashes', 'Draw 1'] }),
      c => { if ((c.mem.m || 0) === 1) { c.draw(1); return; } const tr = [].concat(...c.E.foes(c.state, c.controller).map(o => c.state.players[o].trash));
        if (tr.length) c.askCards({ key: 't', prompt: 'Disposal Order: choose up to 3 cards from the opponent\'s trash (they are recycled).', candidates: ids(tr), cards: tr.map(x => ({ id: x.id, defId: x.defId })), min: 0, max: 3 }); },
      c => { if ((c.mem.m || 0) === 1) return; for (const id of c.mem.t || []) { const x = c.E.getCard(c.state, id); if (x && x.zone === 'trash') c.E.recycleCard(c.state, x); } if ((c.mem.t || []).length) c.log('makes ' + c.mem.t.length + ' card(s) from enemy trashes be recycled.'); }
    ] });

  // Gentle Gemdragon: Wenn du mich oder einen anderen Dragon spielst, mache bis zu 2 Runen bereit.
  define('unl-104', { textDe: 'Wenn du mich oder einen anderen Dragon spielst, mache bis zu 2 Runen bereit.',
    triggers: [{ on: 'played', who: 'you', text: 'Dragon played: ready up to 2 Runes.',
      condition: c => c.ev.ctype === 'unit' && (c.E.getCard(c.state, c.ev.cardId) ? defs[c.E.getCard(c.state, c.ev.cardId).defId].tags.indexOf('Dragon') >= 0 : false),
      resolve(c) { let n = 0; for (const r of c.me.runes) if (n < 2 && r.exhausted) { r.exhausted = false; n++; } if (n) c.log('readies ' + n + ' rune(s) ready.'); } }] });

  // Imposing Challenger: Wenn ich mich bewege, darfst du eine gegnerische Einheit hier mit weniger Macht als ich zu einem anderen Battlefield bewegen.
  define('unl-105', { textDe: 'Wenn ich mich bewege, darfst du eine gegnerische Einheit hier mit weniger Macht als ich zu einem anderen Battlefield bewegen.',
    triggers: [{ on: 'move', who: 'self', text: 'I move: move away an enemy unit with less Might?', condition: c => isBf(c.ev.to) && !!c.card,
      targets: [{ key: 'foe', prompt: 'Choose an enemy unit with less Might (optional).', min: 0, max: 1,
        cand: c => c.card ? ids(c.E.unitsAtZone(c.state, c.ev.to).filter(u => RB.foe(u.controller, c.controller) && c.E.getMight(c.state, u) < c.E.getMight(c.state, c.card))) : [] },
        H.pickDest('foe', (c, u) => c.state.battlefields.map(b => b.id).filter(b => b !== u.zone), { prompt: 'Imposing Challenger: Where is the unit moved?', min: 0 })],
      steps: [
        c => { const u = c.tc('foe')[0], to = (c.choices._dest || [])[0]; if (!u || !to || to === u.zone) return;
          if (c.E.moveUnit(c.state, u, to, {})) c.log('moves ' + c.E.cardName(u) + ' to ' + c.E.bfName(c.state, to) + '.'); }
      ] }] });

  // Repulse: Reaction. Waehle eine eigene Einheit auf einem Battlefield. Kontere einen gegnerischen Zauber/eine Faehigkeit, die sie und keine andere eigene Einheit waehlt.
  define('unl-106', { textDe: 'Reaction. Wähle eine eigene Einheit auf einem Battlefield. Kontere einen gegnerischen Zauber oder eine Fähigkeit, die sie und keine andere eigene Einheit wählt.',
    targets: [{ key: 'unit', prompt: 'Choose a friendly unit at a battlefield.', min: 1, max: 1, cand: c => ids(atBf(friendly(c))) }],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return;
      for (const it of c.E.chainItems(c.state)) {
        if (RB.ally(it.controller, c.controller) || it.cardId === c.cardId) continue;
        if (c.E.chainChooses(c.state, it, t => t.id === u.id) && !c.E.chainChooses(c.state, it, t => t.id !== u.id && RB.ally(t.controller, c.controller) && c.E.isUnit(t))) {
          c.E.counterItem(c.state, it.id); c.log('counters ' + (it.kind === 'spell' ? 'a spell' : 'an ability') + '.'); } } } });

  // Stare Down: eigene Einheit + Battlefield; alle gegnerischen Einheiten dort mit weniger Macht gehen in ihre Basis. Erhalte 1 XP.
  define('unl-107', { textDe: 'Wähle eine eigene Einheit und ein Battlefield. Alle gegnerischen Einheiten dort mit weniger Macht als die gewählte gehen in ihre Basis. Erhalte 1 XP.',
    targets: [{ key: 'unit', prompt: 'Choose a friendly unit.', min: 1, max: 1, cand: c => ids(friendly(c)) }, H.pickBf({ prompt: 'Stare Down: choose a battlefield.', verb: 'Stare Down at' })],
    steps: [
      c => { const u = c.tc('unit')[0]; if (!u) return; const bf = H.chosenBf(c, '_bf'), m = c.E.getMight(c.state, u);
        for (const e of c.E.unitsAtZone(c.state, bf).filter(x => RB.foe(x.controller, c.controller) && c.E.getMight(c.state, x) < m)) c.E.moveUnit(c.state, e, 'base');
        c.E.gainXP(c.state, c.controller, 1, 'Stare Down'); }
    ] });

  // Wily Newtfish: Hast du in diesem Zug XP erhalten, habe ich +1 Macht und Ganking.
  const newtOn = (state, src) => EE().xpGainedThisTurn(state, src.controller) > 0;
  define('unl-108', { textDe: 'Hast du in diesem Zug XP erhalten, habe ich +1 Macht und Ganking.',
    mightMod: (state, src, t) => (t === src && newtOn(state, src) ? 1 : 0),
    grants: (state, src, t) => (t === src && newtOn(state, src) ? ['Ganking'] : []) });

  // Blood Rose: Wenn du eine Einheit spielst, darfst du [1] zahlen, um 1 XP zu erhalten. / Gib 3 XP aus, Erschöpfen: Mache eine Einheit bereit.
  define('unl-109', { textDe: 'Wenn du eine Einheit spielst, darfst du [1] zahlen, um 1 XP zu erhalten. Gib 3 XP aus, erschöpfen: Mache eine Einheit bereit.',
    triggers: [{ on: 'played', who: 'you', text: 'Unit played: pay [1] for 1 XP?', condition: c => c.ev.ctype === 'unit' && c.canPay({ energy: 1 }),
      steps: [c => c.askMay({ key: 'p', prompt: 'Blood Rose: pay [1] to gain 1 XP?' }),
        c => { if (c.yes('p') && c.pay({ energy: 1 })) { c.E.gainXP(c.state, c.controller, 1, 'Blood Rose'); } }] }],
    activated: [{ text: 'Spend 3 XP, exhaust: Ready a unit.', cost: { exhaust: true, xp: 3 }, targets: [unitAny(1, 'Choose a unit (it is readied).')],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.readyCard(c.state, u, c.controller); } }] });

  // Clash of Giants: Zwei Einheiten fuegen sich gegenseitig Schaden in Hoehe ihrer Macht zu.
  define('unl-110', { textDe: 'Wähle zwei Einheiten. Sie fügen sich gegenseitig Schaden in Höhe ihrer Macht zu.',
    targets: [{ key: 'units', prompt: 'Choose two units.', min: 2, max: 2, cand: c => ids(allUnits(c)) }],
    resolve(c) { const [a, b] = c.tc('units'); if (!a || !b) return; const ma = c.E.getMight(c.state, a), mb = c.E.getMight(c.state, b);
      if (mb > 0) c.damage(a, mb); if (ma > 0) c.damage(b, ma); } });

  // Irresistible Faefolk: Wenn ich mich zu einem Battlefield bewege, darfst du eine gegnerische Einheit dorthin bewegen.
  define('unl-112', { textDe: 'Wenn ich mich zu einem Battlefield bewege, darfst du eine gegnerische Einheit zu diesem Battlefield bewegen.',
    triggers: [{ on: 'move', who: 'self', text: 'I move to a battlefield: move an enemy unit there?', condition: c => isBf(c.ev.to),
      targets: [{ key: 'foe', prompt: 'Choose an enemy unit (optional).', min: 0, max: 1, cand: c => ids(allUnits(c).filter(u => RB.foe(u.controller, c.controller) && u.zone !== c.ev.to)) }],
      resolve(c) { const u = c.tc('foe')[0]; if (!u || u.zone === c.ev.to) return; if (c.E.moveUnit(c.state, u, c.ev.to, {})) c.log('moves ' + c.E.cardName(u) + ' to ' + c.E.bfName(c.state, c.ev.to) + '.'); } }] });

  // Master Yi, Tempered: Hunt 2. Level 6: Deflect und Ganking.
  define('unl-113', { textDe: 'Hunt 2. Level 6: Deflect und Ganking.',
    grants: (state, src, t) => (t === src && H.hasLevel(state, src, 6) ? ['Deflect', 'Ganking'] : []) });
  // Nidalee, Cat Form: Ambush. Wenn ich einen Kampf gewinne, ziehe 1.
  define('unl-114', { textDe: 'Ambush. Wenn ich einen Kampf gewinne, ziehe 1.',
    triggers: [{ on: 'winCombat', who: 'self', text: 'I win a combat: Draw 1.', resolve(c) { c.draw(1); } }] });
  // Nilah, Joyful Ascetic: Accelerate, Ganking. Wenn ich mich bewege, erhalte 1 XP.
  define('unl-115', { textDe: 'Accelerate, Ganking. Wenn ich mich bewege, erhalte 1 XP.',
    triggers: [{ on: 'move', who: 'self', text: 'I move: 1 XP.', resolve(c) { c.E.gainXP(c.state, c.controller, 1, 'Nilah'); } }] });
  // Poppy, Paragon: Deflect. Wenn du mich spielst und ein Gegner nah am Sieg ist: mich bereit machen, 3 XP.
  define('unl-116', { textDe: 'Deflect. Wenn du mich spielst und ein Gegner höchstens 3 Punkte vom Siegpunktstand entfernt ist, mache mich bereit und erhalte 3 XP.',
    triggers: [{ on: 'play', text: 'I am played: opponent close to winning - Ready me, 3 XP.', condition: c => c.nearWin(c.oppIdx, 3),
      resolve(c) { if (c.card) c.E.readyCard(c.state, c.card, c.controller); c.E.gainXP(c.state, c.controller, 3, 'Poppy'); } }] });

  // Kha'Zix, Evolving Hunter: Hunt. Wenn ich angreife, darfst du 3 XP ausgeben, um einer gegnerischen Einheit hier Schaden in Hoehe meiner Macht zuzufuegen.
  define('unl-119', { textDe: 'Hunt. Wenn ich angreife, darfst du 3 XP ausgeben, um einer gegnerischen Einheit hier Schaden in Höhe meiner Macht zuzufügen.',
    triggers: [{ on: 'attack', who: 'self', text: 'I attack: spend 3 XP for damage?', condition: c => !!c.card && c.canPay({ xp: 3 }) && c.E.unitsAtZone(c.state, c.card.zone).some(u => RB.foe(u.controller, c.controller)),
      steps: [
        c => c.askMay({ key: 'p', prompt: 'Kha\'Zix: spend 3 XP to deal damage equal to my Might to an enemy unit here?' }),
        c => { if (!c.yes('p') || !c.card) return; const cands = c.E.unitsAtZone(c.state, c.card.zone).filter(u => RB.foe(u.controller, c.controller));
          if (!cands.length || !c.pay({ xp: 3 })) return; c.mem.paid = 1; c.askCards({ key: 'tg', prompt: 'Kha\'Zix: choose an enemy unit here.', candidates: ids(cands), min: 1, max: 1 }); },
        c => { const u = (c.mem.tg || []).map(id => c.E.getCard(c.state, id))[0]; if (c.mem.paid && u && c.card) c.damage(u, c.E.getMight(c.state, c.card)); }
      ] }] });
  // Rengar, Trophy Hunter: Ambush. Darf auf ein Battlefield mit gegnerischen Einheiten gespielt werden.
  define('unl-120', { textDe: 'Ambush. Ich darf auf ein Battlefield mit gegnerischen Einheiten gespielt werden, auch ohne eigene Einheiten dort.', playEnemyBf: true });

})(typeof globalThis !== 'undefined' ? globalThis : this);
