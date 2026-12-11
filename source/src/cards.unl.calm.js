(function (root) { const RB = root.RB = root.RB || {};
  // Unleashed (UNL), Gruppe calm. Jede Karte mit RB.Cards.define('unl-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md und docs/AGENT_BRIEF_CARDS.md.
  // Offene Karten: node tools/todo-cards.js UNL <Gruppe>   (Engine-Wuensche: test/requests/unl.calm.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;   // Engine-Helfer fuer statische Hooks
  const TAGS4 = ['Bird', 'Cat', 'Dog', 'Poro'];
  const tagsOf = c => EE().cardTags(null, c);
  const isUnitC = c => EE().isUnit(c);
  const onBoard = c => c.zone === 'base' || /^bf/.test(c.zone);
  const cardsOf = list => list.map(x => ({ id: x.id, defId: x.defId }));
  // "Look at the top 3 cards of your Main Deck. You may reveal a unit from among them and draw it. Recycle the rest." (Schritt 1 fragt, Schritt 2 fuehrt aus; c.mem.revealed = defId der gezogenen Karte)
  const lookTop3 = name => [
    c => { const top = c.E.peekTop(c.state, c.controller, 3); c.mem.all = top.map(x => x.id); c.mem.pick = []; const u = top.filter(x => defs[x.defId].type === 'unit');
      c.askCards({ key: 'pick', prompt: name + ': May you reveal a unit and draw it? (The rest is recycled.)', candidates: ids(u), min: 0, max: 1, cards: cardsOf(top) }); },
    c => { const pick = (c.mem.pick || [])[0]; c.mem.revealed = null;
      if (pick) { const x = c.E.getCard(c.state, pick); if (x && x.zone === 'deck') { c.mem.revealed = x.defId; c.E.announceReveal(c.state, c.controller, [x], 'deck'); c.E.moveToHand(c.state, x); } }
      let n = 0; for (const id of c.mem.all || []) { const x = c.E.getCard(c.state, id); if (x && x.zone === 'deck' && id !== pick) { c.E.recycleCard(c.state, x); n++; } }
      if (n) c.log('recycles ' + n + ' card(s).'); }
  ];

  // ---- Zauber ----
  // Combat Experience: Reaction. Eine Einheit erhaelt +1 Macht in diesem Zug. Level 6: stattdessen +3.
  define('unl-031', { textDe: 'Reaction. Eine Einheit erhält +1 Macht in diesem Zug. Level 6: stattdessen +3 Macht.', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; const n = c.E.hasLevel(c.state, c.controller, 6) ? 3 : 1;
      c.E.addMod(u, { might: n, until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' +' + n + ' Might (this turn).'); } });
  // Double Trouble: Repeat [2]. Oberste 3 ansehen, eine Einheit darf aufgedeckt und gezogen werden, Rest recyceln.
  define('unl-032', { textDe: 'Repeat [2]. Sieh dir die obersten 3 Karten deines Main Decks an. Du darfst eine Einheit aufdecken und ziehen. Recycele den Rest.', steps: lookTop3('Double Trouble') });
  // Skyward Strike: Bewege eine gegnerische Einheit. Level 6: Betaeube eine gegnerische Einheit.
  const skyDests = (c, u) => ['base'].concat(c.state.battlefields.map(b => b.id)).filter(l => l !== u.zone && (l !== 'base' || !c.E.blocksMoveToBase(c.state, u)));
  define('unl-038', { textDe: 'Bewege eine gegnerische Einheit. Level 6: Betäube eine gegnerische Einheit.',
    targets: [H.unitWithDest({ key: 'unit', prompt: 'Choose an enemy unit (move).', min: 1, max: 1, cand: c => ids(enemy(c)) }, skyDests), H.pickDest('unit', skyDests, { prompt: 'Where should the unit be moved?' }),
      { key: 'stun', prompt: 'Level 6: choose an enemy unit (Stun).', min: 0, max: 1, cand: c => (c.E.hasLevel(c.state, c.controller, 6) ? ids(enemy(c)) : []) }],
    steps: [c => { const u = c.tc('unit')[0], l = (c.choices._dest || [])[0];
      if (u && l && skyDests(c, u).indexOf(l) >= 0 && c.E.moveUnit(c.state, u, l, { effect: true })) c.log('moves ' + c.E.cardName(u) + ' to ' + (l === 'base' ? 'to base' : c.E.bfName(c.state, l)) + '.');
      const s = c.tc('stun')[0]; if (s && c.E.hasLevel(c.state, c.controller, 6) && c.E.stunCard(c.state, s, c.controller)) c.log('stuns ' + c.E.cardName(s) + '.'); }] });
  // Flurry of Feathers: Reaction. "Choose one": Kontere einen Zauber ODER spiele vier Bird-Token.
  define('unl-044', { textDe: 'Reaction. Wähle eins: Kontere einen Zauber; oder spiele vier Bird-Token (1 Macht, Deflect).',
    modes: [
      { text: 'Counter a spell', targets: [{ key: 'spell', prompt: 'Flurry of Feathers: choose a spell to counter.', min: 1, max: 1,
          cand: c => c.E.spellItems(c.state).filter(it => it.cardId !== c.cardId).map(it => it.cardId) }],
        resolve(c) { const id = c.t('spell')[0]; if (id && c.E.counterSpell(c.state, id)) c.log('counters a spell.'); } },
      { text: 'Play four Bird tokens (1 Might, Deflect)',
        resolve(c) { for (let i = 0; i < 4; i++) c.E.createToken(c.state, c.controller, 'bird', 'base', { played: true }); c.log('plays four Bird tokens.'); } }] });
  // Friendship: Reaction. Waehle eine Einheit. +1 Macht (diesen Zug) fuer jeden der Tags Bird, Cat, Dog, Poro unter deinen Einheiten.
  define('unl-046', { textDe: 'Reaction. Wähle eine Einheit. Sie erhält +1 Macht in diesem Zug für jeden der Tags Bird, Cat, Dog und Poro unter deinen Einheiten.', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; const mine = c.E.unitsOnBoard(c.state).filter(x => x.controller === c.controller);
      const n = TAGS4.filter(t => mine.some(x => tagsOf(x).indexOf(t) >= 0)).length;
      if (n) { c.E.addMod(u, { might: n, until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' +' + n + ' Might (this turn).'); } } });

  // ---- Einheiten ----
  // Monch: Wenn ein Gegner eine betaeubte Einheit kontrolliert, koste ich [2] weniger und komme bereit ins Spiel.
  const foeStunned = (state, p) => EE().unitsOnBoard(state).some(u => u.controller !== p && u.stunned);
  define('unl-035', { textDe: 'Kontrolliert ein Gegner eine betäubte Einheit, koste ich [2] weniger und komme bereit ins Spiel.',
    costMod: c => (foeStunned(c.state, c.controller) ? { energy: -2 } : null), entersReady: (state, p) => foeStunned(state, p) });
  // Mutated Mouser: Shield 2, Tank (reine Schluesselwoerter)
  define('unl-036', { textDe: 'Shield 2 (+2 Macht als Verteidiger). Tank.' });
  // Soul Sword: Equip [C], +1 Macht (reine Daten)
  define('unl-039', { ...RB.EquipFx['unl-039'], textDe: 'Equip [C]. +1 Macht.' });
  // Wuju Apprentice: Hunt. Level 6: Wenn du mich spielst, ziehe 1.
  define('unl-040', { textDe: 'Hunt. Level 6: Wenn du mich spielst, ziehe 1.',
    triggers: [{ on: 'play', text: 'Level 6: I am played: Draw 1.', condition: c => c.E.hasLevel(c.state, c.controller, 6), resolve(c) { if (c.E.hasLevel(c.state, c.controller, 6)) c.draw(1); } }] });
  // Allay, Eager Admirer: Deflect. Solange ich an einem Battlefield bin, haben deine anderen Einheiten hier Deflect.
  define('unl-041', { textDe: 'Deflect. Solange ich an einem Battlefield bin, haben deine anderen Einheiten hier Deflect.',
    grants: (state, src, t) => (t !== src && /^bf/.test(src.zone) && t.zone === src.zone && t.controller === src.controller && isUnitC(t) ? ['Deflect'] : []) });
  // Forgotten Signpost: [Action][>] Erschoepfe eine Einheit, die du kontrollierst, [T]: Bewege eine andere eigene Einheit an den Ort der erschoepften Einheit.
  define('unl-045', { textDe: 'Aktion, Erschöpfen: Erschöpfe eine eigene Einheit; bewege eine andere eigene Einheit an den Ort der erschöpften Einheit.',
    activated: [{ text: 'Exhaust + exhaust a friendly unit: move another friendly unit to this unit\'s location.', cost: { exhaust: true },
      targets: [{ key: 'ex', prompt: 'Signpost: exhaust a friendly unit (cost).', cost: true, costAction: 'exhaust', min: 1, max: 1, cand: c => ids(friendly(c).filter(u => !u.exhausted)) },
        { key: 'mv', prompt: 'Signpost: choose another friendly unit to move.', min: 1, max: 1, cand: c => ids(friendly(c)).filter(id => id !== (c.choices.ex || [])[0]) }],
      resolve(c) { const a = c.tc('ex')[0], u = c.tc('mv')[0]; if (!a || !u || a === u || !onBoard(a) || !onBoard(u) || u.zone === a.zone) return;
        if (c.E.moveUnit(c.state, u, a.zone, { effect: true })) c.log('moves ' + c.E.cardName(u) + ' to ' + (a.zone === 'base' ? 'to base' : c.E.bfName(c.state, a.zone)) + '.'); } }] });
  // Mosstomper: Hunt 2. Level 3: +1 Macht und Deflect.
  define('unl-047', { textDe: 'Hunt 2. Level 3: +1 Macht und Deflect.',
    mightMod: (state, src, t) => (t === src && H.hasLevel(state, src, 3) ? 1 : 0),
    grants: (state, src, t) => (t === src && H.hasLevel(state, src, 3) ? ['Deflect'] : []) });
  // Trevor Snoozebottom: Shield. Wenn ich halte, spiele einen bereiten Sprite-Token (3 Macht, Temporary) hier.
  define('unl-048', { textDe: 'Shield. Wenn ich halte, spiele einen bereiten Sprite-Token (3 Macht, Temporary) hier.',
    triggers: [{ on: 'hold', who: 'self', text: 'I hold: play a ready Sprite token here.', condition: c => !!c.card && onBoard(c.card) && c.card.zone !== 'base',
      resolve(c) { if (c.card && c.card.zone !== 'base' && c.E.createToken(c.state, c.controller, 'sprite', c.card.zone, { ready: true, played: true })) c.log('plays a ready Sprite token at ' + c.E.bfName(c.state, c.card.zone) + '.'); } }] });
  // Honeyfruit: Kommt erschoepft ins Spiel. [T]: [Reaction] Fuege [A] hinzu. Level 6: [T]: fuege [1][A] hinzu.
  define('unl-049', { textDe: 'Kommt erschöpft ins Spiel. Erschöpfen, Reaction: Füge [A] hinzu. Level 6: Erschöpfen, Reaction: Füge [1][A] hinzu.', entersExhausted: true,
    activated: [{ text: 'Level 6, Exhaust: add [1][A].', timing: 'reaction', cost: { exhaust: true }, mana: { energy: 1, power: 1, domain: 'any' }, condition: c => c.E.hasLevel(c.state, c.controller, 6) },
      { text: 'Exhaust: add [A].', timing: 'reaction', cost: { exhaust: true }, mana: { power: 1, domain: 'any' } }] });
  // Ivern, Nurturer: Wenn du mich spielst oder ich halte: oberste 3 ansehen, Einheit aufdecken+ziehen, Rest recyceln. Wurde Bird/Cat/Dog/Poro aufgedeckt: buffe eine eigene Einheit.
  const ivernSteps = lookTop3('Ivern').concat([
    c => { const d = c.mem.revealed; if (!d || !defs[d].tags.some(t => TAGS4.indexOf(t) >= 0)) return;
      const cand = friendly(c); if (cand.length) c.askCards({ key: 'bf', prompt: 'Ivern: choose a friendly unit (Buff).', candidates: ids(cand), min: 1, max: 1 }); },
    c => { const u = (c.mem.bf || []).map(id => c.E.getCard(c.state, id))[0]; if (u && onBoard(u) && c.E.buffCard(c.state, u, c.controller) !== false) c.log('buffed ' + c.E.cardName(u) + '.'); }]);
  define('unl-051', { textDe: 'Wenn du mich spielst oder ich halte: Sieh dir die obersten 3 Karten an, du darfst eine Einheit aufdecken und ziehen, recycele den Rest. Deckst du so einen Bird, Cat, Dog oder Poro auf, buffe eine eigene Einheit.',
    triggers: [{ on: 'play', who: 'self', text: 'I am played: look at the top 3 cards.', steps: ivernSteps },
      { on: 'hold', who: 'self', text: 'I hold: look at the top 3 cards.', steps: ivernSteps }] });
  // Vex, Mocking: Shield, Tank. Wenn du eine gegnerische Einheit an einem Battlefield betaeubst, darfst du mich zu diesem Battlefield bewegen.
  define('unl-055', { textDe: 'Shield. Tank. Wenn du eine gegnerische Einheit an einem Battlefield betäubst, darfst du mich zu diesem Battlefield bewegen.',
    triggers: [{ on: 'stun', who: 'you', text: 'Enemy stunned: move to this battlefield?', condition: c => !!c.card && c.ev.targetCtrl !== c.controller && /^bf/.test(c.ev.bf || '') && c.card.zone !== c.ev.bf && onBoard(c.card),
      steps: [c => c.askMay({ key: 'm', prompt: 'Vex: Zu ' + c.E.bfName(c.state, c.ev.bf) + ' with Stealthy Pursuer?' }),
        c => { const u = c.card; if (c.yes('m') && u && onBoard(u) && u.zone !== c.ev.bf && c.E.moveUnit(c.state, u, c.ev.bf, { effect: true })) c.log('moves Vex to ' + c.E.bfName(c.state, c.ev.bf) + '.'); }] }] });
  // Yuumi, Magical Cat: Wenn ich angreife oder verteidige, gib einer deiner anderen Einheiten hier +3 Macht und Tank (diesen Zug).
  const yuumi = on => ({ on, who: 'self', text: 'I ' + (on === 'attack' ? 'attack' : 'defend') + ': another friendly unit here +3 Might and Tank.',
    targets: [{ key: 'u', prompt: 'Yuumi: choose another friendly unit here (+3 Might and Tank).', min: 1, max: 1, cand: c => ids(c.E.unitsAtZone(c.state, c.ev.bf).filter(u => u.controller === c.controller && u.id !== c.cardId)) }],
    resolve(c) { const u = c.tc('u')[0]; if (u && onBoard(u)) { c.E.addMod(u, { might: 3, keywords: ['Tank'], until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' +3 Might and Tank (this turn).'); } } });
  define('unl-056', { textDe: 'Wenn ich angreife oder verteidige, gib einer deiner anderen Einheiten hier +3 Macht und Tank in diesem Zug.', triggers: [yuumi('attack'), yuumi('defend')] });
  // Alpha Wildclaw: Tank. Deine Einheiten hier mit weniger Macht als ich koennen nicht von gegnerischen Zaubern/Faehigkeiten gewaehlt werden.
  define('unl-057', { textDe: 'Tank. Deine Einheiten hier mit weniger Macht als ich können nicht von gegnerischen Zaubern und Fähigkeiten gewählt werden.',
    cantBeChosen: (state, src, byPlayer, t) => byPlayer !== src.controller && t !== src && t.controller === src.controller && t.zone === src.zone && onBoard(src) && isUnitC(t) && EE().getMight(state, t) < EE().getMight(state, src) });
  // Master Yi, Unstoppable: Level 3/6/11: Kosten sinken ([2][C] / [4][C][C] / [6][C][C][C]); Level 16: nicht von Gegnern waehlbar.
  define('unl-059', { textDe: 'Level 3: Ich koste [2][C] weniger. Level 6: stattdessen [4][C][C]. Level 11: stattdessen [6][C][C][C]. Level 16: Ich kann nicht von gegnerischen Zaubern und Fähigkeiten gewählt werden.',
    costMod: c => { const L = n => c.E.hasLevel(c.state, c.controller, n); const k = L(11) ? 3 : L(6) ? 2 : L(3) ? 1 : 0; return k ? { energy: -2 * k, power: -k } : null; },
    cantBeChosen: (state, src, byPlayer, t) => t === src && byPlayer !== src.controller && EE().hasLevel(state, src.controller, 16) });
})(typeof globalThis !== 'undefined' ? globalThis : this);
