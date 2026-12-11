(function (root) { const RB = root.RB = root.RB || {};
  // Unleashed (UNL), Gruppe sig. Jede Karte mit RB.Cards.define('unl-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md und docs/AGENT_BRIEF_CARDS.md.
  // Offene Karten: node tools/todo-cards.js UNL <Gruppe>   (Engine-Wuensche: test/requests/unl.sig.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;   // Engine-Helfer fuer statische Hooks
  const TAGS4 = ['Bird', 'Cat', 'Dog', 'Poro'];
  const bfOpts = c => c.state.battlefields.map(b => b.id);
  const bfLabel = (c, z) => (z === 'base' ? 'Base' : c.E.bfName(c.state, z));
  const tagCount = (state, p) => { const us = EE().unitsOnBoard(state).filter(u => u.controller === p); return TAGS4.filter(t => us.some(u => RB.Engine._.E.cardTags(null, u).indexOf(t) >= 0)).length; };
  const tempCount = (state, p) => EE().unitsOnBoard(state).filter(u => u.controller === p && EE().hasKeyword(state, u, 'Temporary')).length;

  // ================= Signature / Multi =================
  // Thrill of the Hunt: Reaction. Verbanne eine eigene Einheit, dann spielt ihr Besitzer sie auf ein beliebiges Battlefield ohne Kosten.
  define('unl-184', { textDe: 'Reaction. Verbanne eine eigene Einheit; ihr Besitzer spielt sie dann ohne Kosten auf ein beliebiges Battlefield.',
    targets: [friendlyUnit],
    steps: [c => {
      const u = c.tc('unit')[0]; if (!u) return;
      c.mem.owner = u.owner; c.mem.uid = u.id; c.mem.tok = u.token ? 1 : 0;
      c.E.banish(c.state, u); c.log('banishes ' + c.E.cardName(u) + '.');
      if (!u.token) c.askOption({ key: 'dest', prompt: 'Thrill of the Hunt: play to which battlefield?', options: bfOpts(c).map(z => bfLabel(c, z)), player: u.owner === c.controller ? undefined : u.owner });
    }, c => {
      const u = c.E.getCard(c.state, c.mem.uid);
      if (u && !c.mem.tok && u.zone === 'banished') { const to = bfOpts(c)[c.mem.dest || 0]; if (c.playFree(u, { ignoreEnergy: true, ignorePower: true, to, player: c.mem.owner })) c.log('plays ' + c.E.cardName(u) + ' to ' + bfLabel(c, to) + '.'); }
    }] });

  // Alpha Strike: Action. Eine eigene Einheit verursacht Schaden in Hoehe ihrer Macht, verteilt auf gegnerische Einheiten auf Battlefields. Fuer jede dadurch getoetete Einheit: 1 XP.
  define('unl-192', { textDe: 'Action. Eine eigene Einheit verursacht Schaden in Höhe ihrer Macht, beliebig verteilt auf gegnerische Einheiten auf Battlefields. Für jede dadurch getötete Einheit: erhalte 1 XP.',
    targets: [friendlyUnit],
    steps: [c => {
      const m = c.mem, u = c.tc('unit')[0];
      if (m.i === undefined) { if (!u) return; m.i = 0; m.left = Math.max(0, c.E.getMight(c.state, u)); m.alloc = {}; m.list = ids(atBf(enemy(c))); m.src = u.id; }
      if (m.pend !== undefined) { m.alloc[m.list[m.i]] = m.pend; m.left -= m.pend; m.i++; m.pend = undefined; }
      if (m.i >= m.list.length) return;
      if (m.left <= 0) return;
      if (m.i === m.list.length - 1) { m.alloc[m.list[m.i]] = m.left; m.left = 0; m.i++; return; }
      const t = c.E.getCard(c.state, m.list[m.i]), opts = []; for (let k = 0; k <= m.left; k++) opts.push(k + ' damage');
      c.askOption({ key: 'pend', prompt: 'Alpha Strike: How much damage to ' + c.E.cardName(t) + '? (remaining ' + m.left + ')', options: opts }); return 'repeat';
    }, c => {
      const src = c.E.getCard(c.state, c.mem.src); if (!src) return;
      const hit = [];
      for (const id of Object.keys(c.mem.alloc || {})) { const t = c.E.getCard(c.state, id); const n = c.mem.alloc[id]; if (t && n > 0 && c.E.unitsAtBf(c.state).indexOf(t) >= 0) { c.damage(t, n); hit.push(t); } }
      const kills = hit.filter(t => (t.damage > 0 && t.damage >= c.E.getMight(c.state, t)) || (t.damageKill && t.damage > 0)).length;
      if (kills) { c.E.gainXP(c.state, c.controller, kills, 'Alpha Strike'); c.log('kills ' + kills + ' unit(s): ' + kills + ' XP.'); }
    }] });

  // Shadow: Spielst du mich auf ein Battlefield, komme ich bereit ins Spiel. Action: [1][A], Erschoepfen: Betaeube eine angreifende gegnerische Einheit hier.
  define('unl-194', { textDe: 'Spielst du mich auf ein Battlefield, komme ich bereit ins Spiel. Action: [1][A], Erschöpfen: Betäube eine angreifende gegnerische Einheit hier.',
    entersReady: (state, p, card) => /^bf/.test(card.zone),
    activated: [{ text: '[1][A], Exhaust: Stun an attacking enemy unit here.', cost: { exhaust: true, energy: 1, any: 1 },
      condition: c => !!c.card && /^bf/.test(c.card.zone) && c.E.unitsAtZone(c.state, c.card.zone).some(u => u.controller !== c.controller && u.attacking),
      targets: [{ key: 'unit', prompt: 'Shadow: choose an attacking enemy unit here.', min: 1, max: 1,
        cand: c => (c.card && /^bf/.test(c.card.zone) ? ids(c.E.unitsAtZone(c.state, c.card.zone).filter(u => u.controller !== c.controller && u.attacking)) : []) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u && u.attacking && c.E.stunCard(c.state, u, c.controller)) c.log('stuns ' + c.E.cardName(u) + '.'); } }] });

  // Daisy!: Ich komme bereit ins Spiel. Kosten -[1] je Tag (Bird, Cat, Dog, Poro) unter deinen Einheiten. Wenn ich angreife und deine Einheiten alle 4 Tags haben: betaeube eine gegnerische Einheit hier.
  define('unl-196', { textDe: 'Ich komme bereit ins Spiel. Kosten -[1] für jeden der Tags Bird, Cat, Dog, Poro unter deinen Einheiten. Wenn ich angreife und deine Einheiten alle 4 Tags haben: betäube eine gegnerische Einheit hier.',
    enterReady: true,
    costMod: c => { const n = tagCount(c.state, c.controller); return n ? { energy: -n } : null; },
    triggers: [{ on: 'attack', who: 'self', text: 'I attack (all 4 tags): Stun an enemy unit here.',
      condition: c => !!c.card && tagCount(c.state, c.controller) >= 4,
      targets: [{ key: 'unit', prompt: 'Daisy!: choose an enemy unit here (Stun).', min: 1, max: 1, cand: c => (c.card ? ids(c.E.unitsAtZone(c.state, c.card.zone).filter(u => u.controller !== c.controller)) : []) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u && c.E.stunCard(c.state, u, c.controller)) c.log('stuns ' + c.E.cardName(u) + '.'); } }] });

  // Moonfall: Action. Waehle ein Battlefield mit eigenen Einheiten. Du darfst bis zu eine gegnerische Einheit dorthin bewegen. Dann erhalten gegnerische Einheiten dort -2 Macht (diesen Zug).
  define('unl-198', { textDe: 'Action. Wähle ein Battlefield, auf dem du Einheiten hast. Du darfst bis zu eine gegnerische Einheit dorthin bewegen. Dann erhalten gegnerische Einheiten dort -2 Macht in diesem Zug.',
    targets: [H.pickBf({ prompt: 'Moonfall: choose a battlefield with friendly units.', verb: 'Moonfall at', cands: c => bfOpts(c).filter(z => c.E.unitsAtZone(c.state, z).some(u => u.controller === c.controller)) }),
      { key: 'mv', prompt: 'Moonfall: Up to one enemy unit to this battlefield with Stealthy Pursuer?', min: 0, max: 1, cand: c => { const z = H.chosenBf(c, '_bf'); return z ? ids(enemy(c).filter(u => u.zone !== z)) : []; } }],
    steps: [c => {
      const z = H.chosenBf(c, '_bf'); if (!z) return;
      const u = c.tc('mv')[0];
      if (u && c.E.unitsOnBoard(c.state).indexOf(u) >= 0 && c.E.moveUnit(c.state, u, z)) c.log('moves ' + c.E.cardName(u) + ' to ' + bfLabel(c, z) + '.');
      for (const t of c.E.unitsAtZone(c.state, z).filter(x => x.controller !== c.controller)) c.E.addMod(t, { might: -2, until: 'endOfTurn' });
      c.log('enemy units at ' + bfLabel(c, z) + ' get -2 Might (this turn).');
    }] });

  const vaDests = (c, u) => ['base'].concat(bfOpts(c)).filter(z => z !== u.zone);
  // Void Assault: Bewege eine eigene Einheit, dann eine gegnerische Einheit. (Bewegen sich beide auf dasselbe Battlefield, das du nicht kontrollierst, bist du der Angreifer.)
  define('unl-202', { textDe: 'Bewege eine eigene Einheit, dann eine gegnerische Einheit. (Ziehen beide auf dasselbe Battlefield, das du nicht kontrollierst, bist du der Angreifer.)',
    targets: [H.unitWithDest({ key: 'own', prompt: 'Void Assault: choose a friendly unit (move).', min: 1, max: 1, cand: c => ids(friendly(c)) }, vaDests), H.pickDest('own', vaDests, { key: '_dest', prompt: 'Void Assault: Where is your unit moved?' }),
      H.unitWithDest({ key: 'foe', prompt: 'Void Assault: choose an enemy unit (move).', min: 1, max: 1, cand: c => ids(enemy(c)) }, vaDests), H.pickDest('foe', vaDests, { key: '_dest2', prompt: 'Void Assault: Where is the enemy unit moved?' })],
    steps: [c => { const u = c.tc('own')[0]; if (!u) return; c.mem.ctl = c.state.battlefields.map(b => b.controller);
      const to = (c.choices._dest || [])[0]; if (to && vaDests(c, u).indexOf(to) >= 0 && c.E.moveUnit(c.state, u, to)) { c.mem.moved1 = 1; c.log('moves ' + c.E.cardName(u) + ' to ' + bfLabel(c, u.zone) + '.'); } },
    c => { const t = c.tc('foe')[0]; if (!t) return; const to = (c.choices._dest2 || [])[0]; if (!to || vaDests(c, t).indexOf(to) < 0) return;
      if (c.E.moveUnit(c.state, t, to)) c.log('moves ' + c.E.cardName(t) + ' to ' + bfLabel(c, t.zone) + '.');   // Angreifer: zentrale Regel (Engine) - die zuerst bewegte eigene Einheit macht das Battlefield umkaempft
    }] });

  // Keeper's Verdict: Action. Waehle eine gegnerische Einheit auf einem Battlefield. Ihr Besitzer legt sie oben oder unten auf sein Hauptdeck.
  define('unl-204', { textDe: 'Action. Wähle eine gegnerische Einheit auf einem Battlefield. Ihr Besitzer legt sie oben oder unten auf sein Hauptdeck.',
    targets: [{ key: 'unit', prompt: 'Keeper\'s Verdict: choose an enemy unit at a battlefield.', min: 1, max: 1, cand: c => ids(atBf(enemy(c))) }],
    steps: [c => { const u = c.tc('unit')[0]; if (!u) return; c.mem.uid = u.id;
      if (u.token) return; c.askOption({ key: 'pos', prompt: 'Keeper\'s Verdict: ' + c.E.cardName(u) + ' on top or bottom of your Main Deck?', options: ['Oben', 'Unten'], player: u.owner === c.controller ? undefined : u.owner });
    }, c => { const u = c.E.getCard(c.state, c.mem.uid); if (!u || c.E.unitsAtBf(c.state).indexOf(u) < 0) return;
      const top = !u.token && (c.mem.pos || 0) === 0; const nm = c.E.cardName(u);
      c.E.moveCardTo(c.state, u, 'deck', { top }); c.log('puts ' + nm + (u.token ? ' (token) away.' : top ? ' on top of the Main Deck.' : ' on the bottom of the Main Deck.')); }] });

  // ================= Legenden =================
  // Rengar: Wenn du eine Einheit spielst, gib einer Einheit +1 Macht in diesem Zug.
  define('unl-183', { textDe: 'Wenn du eine Einheit spielst, erhält eine Einheit +1 Macht in diesem Zug.',
    triggers: [{ on: 'played', who: 'you', text: 'You play a unit: a unit gets +1 Might.', condition: c => c.ev.ctype === 'unit',
      targets: [unitAny(1)],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: 1, until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' +1 Might (this turn).'); } } }] });

  // Pyke: [1], T: Bringe eine eigene Einheit auf einem Battlefield auf die Hand ihres Besitzers. Spiele ein Gold (erschoepft).
  define('unl-185', { textDe: '[1], Erschöpfen: Bringe eine eigene Einheit auf einem Battlefield zurück auf die Hand ihres Besitzers. Spiele ein Gold (erschöpft).',
    activated: [{ text: '[1], Exhaust: return a friendly unit to hand, play a Gold.', cost: { exhaust: true, energy: 1 },
      targets: [{ key: 'unit', prompt: 'Pyke: choose a friendly unit at a battlefield.', min: 1, max: 1, cand: c => ids(atBf(friendly(c))) }],
      resolve(c) { const u = c.tc('unit')[0]; if (!u) return; c.E.returnToHand(c.state, u); c.log('returns ' + c.E.cardName(u) + ' back to hand.'); c.E.playGold(c.state, c.controller, 1); c.log('plays a Gold (exhausted).'); } }] });

  // Vi: Wenn du eroberst und mindestens 3 Ueberschussschaden zugewiesen hast, darfst du mich erschoepfen, um eine Einheit bereit zu machen.
  define('unl-187', { textDe: 'Wenn du eroberst und mindestens 3 Überschussschaden zugewiesen hast, darfst du mich erschöpfen, um eine Einheit bereit zu machen.',
    triggers: [{ on: 'conquer', who: 'you', text: 'Conquer (3+ excess): exhaust Vi to ready a unit?',
      condition: c => (c.ev.excess || 0) >= 3 && !!c.card && !c.card.exhausted && c.E.unitsOnBoard(c.state).some(u => u.exhausted),
      steps: [c => c.askMay({ key: 'go', prompt: 'Exhaust Vi to ready a unit?' }),
        c => { if (c.yes('go') && c.card && !c.card.exhausted) c.askCards({ key: 'u', prompt: 'Vi: which unit do you ready?', candidates: ids(c.E.unitsOnBoard(c.state).filter(u => u.exhausted)), min: 1, max: 1 }); },
        c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (c.yes('go') && c.card && !c.card.exhausted && u && u.exhausted) { c.card.exhausted = true; c.E.readyCard(c.state, u, c.controller); c.log('readies ' + c.E.cardName(u) + ' ready.'); } }] }] });

  // Lillia: [4], T: Spiele einen bereiten 3-Macht-Sprite-Token mit Temporary. Die Faehigkeit kostet [1] weniger je eigener Einheit mit Temporary.
  // Dynamische Kosten als Stufen: je Anzahl eigener Temporary-Einheiten (0..4+) eine Faehigkeit; nur die passende ist aktivierbar.
  define('unl-189', { textDe: '[4], Erschöpfen: Spiele einen bereiten Sprite-Token (3 Macht, Temporary). Die Fähigkeit kostet [1] weniger für jede eigene Einheit mit Temporary.',
    activated: [0, 1, 2, 3, 4].map(k => ({ text: '[' + (4 - k) + '], Exhaust: play a ready Sprite token (3 Might, Temporary).' + (k ? ' (' + k + ' Temporary unit' + (k > 1 ? 'en' : '') + (k === 4 ? ' or more' : '') + ')' : ''),
      cost: { exhaust: true, energy: 4 - k },
      condition: c => { const n = tempCount(c.state, c.controller); return k === 4 ? n >= 4 : n === k; },
      resolve(c) { if (c.E.createToken(c.state, c.controller, 'sprite', 'base', { ready: true })) c.log('plays a ready Sprite token.'); } })) });

  // Master Yi: Level 6: Deine Einheiten haben +1 Macht. Level 11: Deine Einheiten kommen bereit ins Spiel.
  define('unl-191', { textDe: 'Level 6: Deine Einheiten haben +1 Macht. Level 11: Deine Einheiten kommen bereit ins Spiel.',
    mightMod: (state, src, t) => (t.controller === src.controller && EE().isUnit(t) && (t.zone === 'base' || /^bf/.test(t.zone)) && H.hasLevel(state, src, 6) ? 1 : 0),
    enterReadyAura: (state, src, card) => card.controller === src.controller && defs[card.defId].type === 'unit' && H.hasLevel(state, src, 11) });

  // Vex, Gloomist: Wenn du oder ein Verbuendeter haeltst, darfst du mich erschoepfen, um 1 Karte zu ziehen.
  define('unl-193', { textDe: 'Wenn du oder ein Verbündeter hältst, darfst du mich erschöpfen, um 1 Karte zu ziehen.',
    triggers: [{ on: 'hold', who: 'you', text: 'You hold: exhaust Vex to draw 1 card?', condition: c => !!c.card && !c.card.exhausted,
      steps: [c => { if (c.card && !c.card.exhausted) c.askMay({ key: 'd', prompt: 'Exhaust Vex to draw 1 card?' }); },
        c => { if (c.yes('d') && c.card && !c.card.exhausted) { c.card.exhausted = true; c.draw(1); } }] }] });

  // LeBlanc: Wenn du eroberst oder haeltst, darfst du 1 Karte abwerfen und mich erschoepfen: spiele dort einen bereiten Reflection-Token; er wird zur Kopie einer anderen Einheit dort und erhaelt Temporary.
  const leblanc = on => ({ on, who: 'you', text: 'You score: exhaust LeBlanc and discard 1 card for a Reflection token?',
    condition: c => !!c.card && !c.card.exhausted && c.me.hand.length > 0 && c.E.unitsAtZone(c.state, c.ev.bf).some(u => u !== c.card),
    steps: [c => c.askMay({ key: 'go', prompt: 'LeBlanc: discard 1 card and exhaust LeBlanc to play a Reflection token?' }),
      c => { if (c.yes('go') && c.card && !c.card.exhausted && c.me.hand.length) c.askCards({ key: 'd', prompt: 'LeBlanc: which card is discarded?', candidates: ids(c.me.hand), min: 1, max: 1 }); },
      c => { const d = (c.mem.d || [])[0]; if (!c.yes('go') || !d || !c.card || c.card.exhausted) return;
        const cands = ids(c.E.unitsAtZone(c.state, c.ev.bf).filter(u => u !== c.card)); if (!cands.length) return;
        c.E.discard(c.state, c.controller, d); c.card.exhausted = true; c.mem.paid = 1;
        c.askCards({ key: 'cp', prompt: 'LeBlanc: which other unit here is copied?', candidates: cands, min: 1, max: 1 }); },
      c => { if (!c.mem.paid) return; const u = c.E.getCard(c.state, (c.mem.cp || [])[0]); if (!u || c.E.unitsAtZone(c.state, c.ev.bf).indexOf(u) < 0) return;
        const t = c.E.createToken(c.state, c.controller, 'reflection', c.ev.bf, { ready: true }); if (!t) return;
        c.E.becomeCopy(c.state, t, u); c.E.addMod(t, { keywords: ['Temporary'], until: 'permanent' }); c.log('plays a Reflection token as a copy of ' + c.E.cardName(u) + ' (Temporary).'); }] });
  define('unl-199', { textDe: 'Wenn du eroberst oder hältst, darfst du 1 Karte abwerfen und mich erschöpfen: spiele dort einen bereiten Reflection-Token, der zur Kopie einer anderen Einheit dort wird und Temporary erhält.',
    triggers: [leblanc('conquer'), leblanc('hold')] });

  // Kha'Zix: Wenn du einen Kampf gewinnst, erhalte 1 XP. 1 XP ausgeben, T: Buffe eine Einheit. 2 XP ausgeben, T: Bewege eine erschoepfte eigene Einheit von einem Battlefield in ihre Basis.
  define('unl-201', { textDe: 'Wenn du einen Kampf gewinnst, erhalte 1 XP. Gib 1 XP aus, Erschöpfen: Buffe eine Einheit. Gib 2 XP aus, Erschöpfen: Bewege eine erschöpfte eigene Einheit von einem Battlefield in ihre Basis.',
    triggers: [{ on: 'combatWon', who: 'you', text: 'You win a combat: 1 XP.', resolve(c) { c.E.gainXP(c.state, c.controller, 1, 'Kha\'Zix'); } }],
    activated: [{ text: 'Spend 1 XP, Exhaust: Buff a unit.', cost: { exhaust: true, xp: 1 }, targets: [unitAny(1)],
      resolve(c) { const u = c.tc('unit')[0]; if (u && c.E.buffCard(c.state, u, c.controller) !== false) c.log('buffed ' + c.E.cardName(u) + '.'); } },
    { text: 'Spend 2 XP, Exhaust: move an exhausted friendly unit from a battlefield to base.', cost: { exhaust: true, xp: 2 },
      targets: [{ key: 'unit', prompt: 'Kha\'Zix: choose an exhausted friendly unit at a battlefield.', min: 1, max: 1, cand: c => ids(atBf(friendly(c)).filter(u => u.exhausted)) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u && u.exhausted && /^bf/.test(u.zone) && c.E.moveUnit(c.state, u, 'base')) c.log('moves ' + c.E.cardName(u) + ' to base.'); } }] });

  // Poppy: Wenn du haeltst, erhalte 1 XP. 3 XP ausgeben, T: Ziehe 1.
  define('unl-203', { textDe: 'Wenn du hältst, erhalte 1 XP. Gib 3 XP aus, Erschöpfen: Ziehe 1 Karte.',
    triggers: [{ on: 'hold', who: 'you', text: 'You hold: 1 XP.', resolve(c) { c.E.gainXP(c.state, c.controller, 1, 'Poppy'); } }],
    activated: [{ text: 'Spend 3 XP, Exhaust: Draw 1 card.', cost: { exhaust: true, xp: 3 }, resolve(c) { c.draw(1); } }] });

})(typeof globalThis !== 'undefined' ? globalThis : this);
