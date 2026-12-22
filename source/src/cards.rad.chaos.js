(function (root) { const RB = root.RB = root.RB || {};
  // Radiance (RAD), Gruppe chaos. Jede Karte mit RB.Cards.define('rad-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md ("Radiance") und docs/AGENT_BRIEF_CARDS.md.
  // [Deploy], [Disarm N] und [Show Off] liest cards.js aus dem Kartentext (Beweis-Karten: cards.rad.core.js). Typ-Korrekturen der Rohdaten: docs/RULES_RAD.md, per define(code, { type: ... }).
  // Offene Karten: node tools/todo-cards.js RAD <Gruppe>   (Engine-Wuensche: test/requests/rad.chaos.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;
  const nm = (c, u) => c.E.cardName(u);
  const locName = (c, z) => (z === 'base' ? 'to base' : 'to ' + c.E.bfName(c.state, z));
  const myUnits = c => c.E.unitsOnBoard(c.state).filter(u => u.controller === c.controller);
  const chaosC = { power: 1, domains: ['Chaos'] };   // [C]
  // Bombe an ein gewaehltes Battlefield (zwei Schritte: Frage, dann Token); Schluessel 'bf'
  const placeBomb = c => { const bf = H.chosenBf(c, '_bf') || c.bfPick('bf'); if (bf && c.E.createToken(c.state, c.controller, 'bomb', bf, { played: true, ready: true })) c.log('plays a Bomb token to ' + c.E.bfName(c.state, bf) + '.'); };
  const whereDests = (c, u) => ['base'].concat(c.state.battlefields.map(b => b.id)).filter(l => l !== u.zone && (l !== 'base' || !c.E.blocksMoveToBase(c.state, u)));
  const moveWhere = c => { const u = c.tc('unit')[0], l = (c.choices._dest || [])[0]; if (u && l && whereDests(c, u).indexOf(l) >= 0 && c.E.moveUnit(c.state, u, l, { effect: true })) { c.log('moves ' + nm(c, u) + ' ' + locName(c, l) + '.'); return true; } return false; };

  // ---- Typ-Korrekturen der Rohdaten (docs/RULES_RAD.md) ----
  // Brawl: Gib einer Einheit in diesem Zug [Assault] in Hoehe ihrer Macht.
  define('rad-004', { textDe: 'Aktion. Eine Einheit erhält in diesem Zug Assault in Höhe ihrer Macht.', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; const n = c.E.getMight(c.state, u); if (n < 1) return; c.E.addMod(u, { keywords: ['Assault ' + n], until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' Assault ' + n + ' (this turn).'); } });

  // Runeblade Anvil (Gear): Wenn du dies spielst oder es das Brett verlaesst, verbanne die oberste Karte deines Main Decks; bis zur naechsten Ending Phase spielbar.
  const anvilBanish = c => { if (c.E.banishTopPlayable(c.state, c.controller)) c.log('banishes the top card of the Main Deck (playable until your next Ending Phase).'); };
  define('rad-012', { type: 'gear', textDe: 'Wenn du dies spielst oder es das Brett verlässt, verbanne die oberste Karte deines Main Decks. Bis zu deiner nächsten Ending Phase darfst du sie spielen. [2][C], Erschöpfen: Töte dies.',
    triggers: [{ on: 'play', text: 'Played: banish the top card.', resolve: anvilBanish },
      { on: 'leave', text: 'Leaves the board: banish the top card.', resolve: anvilBanish }],
    activated: [{ text: '[2][C], Exhaust: kill this.', cost: { exhaust: true, energy: 2, power: 1, domains: ['Chaos'] }, resolve(c) { if (c.card) c.E.kill(c.state, c.card); } }] });

  // Momentary Companion: Wenn du mich spielst und es nicht dein Zug ist, gib mir Temporary.
  define('rad-095', { textDe: 'Hidden. Wenn du mich spielst und es nicht dein Zug ist, erhalte ich Temporary.',
    triggers: [{ on: 'play', text: 'Played (not your turn): I gain Temporary.', condition: c => c.state.active !== c.controller,
      resolve(c) { if (c.card) { c.E.addMod(c.card, { keywords: ['Temporary'], until: 'permanent' }); c.log('gives Momentary Companion Temporary.'); } } }] });

  // Satchel Charge: Bewege eine eigene Einheit, dann spiele einen Bomb-Token an ein Battlefield.
  define('rad-096', { textDe: 'Aktion. Bewege eine eigene Einheit, dann spiele einen Bomb-Gear-Token an ein Battlefield.',
    targets: [H.unitWithDest({ key: 'unit', prompt: 'Satchel Charge: choose a friendly unit (move).', min: 1, max: 1, cand: c => ids(friendly(c)) }, whereDests), H.pickDest('unit', whereDests, { prompt: 'Satchel Charge: Where is the unit moved?' }),
      H.pickBf({ key: '_bf', prompt: 'Satchel Charge: Which Battlefield gets the bomb?', verb: 'Bomb at' })],
    steps: [c => { moveWhere(c); },
      placeBomb] });

  // Siren of the Shallows (Einheit laut Rohdaten-Korrektur): Disarm, Ganking stehen im Text.
  define('rad-097', { type: 'unit', textDe: 'Disarm. Ganking (ich kann von Battlefield zu Battlefield ziehen).' });

  // Siren's Song: Bewege eine gegnerische Einheit, die sich in diesem Zug bewegt hat.
  define('rad-098', { textDe: 'Reaktion. Bewege eine gegnerische Einheit, die sich in diesem Zug bewegt hat.',
    targets: [H.unitWithDest({ key: 'unit', prompt: 'Siren\'s Song: choose an enemy unit that moved this turn.', min: 1, max: 1, cand: c => ids(enemy(c).filter(u => u.moves > 0)) }, whereDests), H.pickDest('unit', whereDests, { prompt: 'Siren\'s Song: Where is the unit moved?' })],
    steps: [c => { moveWhere(c); }] });

  // Suave Negotiator: Waehle einen Gegner; du und er ziehen je 1 (1 gegen 1: der Gegner).
  define('rad-099', { textDe: 'Wenn du mich spielst, wähle einen Gegner. Du und dieser Spieler ziehen je 1 Karte.',
    triggers: [{ on: 'play', text: 'Played: you and the opponent each Draw 1.', resolve(c) { c.draw(1); c.E.draw(c.state, c.oppIdx, 1); c.log('and the opponent each draw 1 card.'); } }] });

  // The Waters' Wage: Spiele ein erschoepftes Gold; ist es dein Zug und wurde dies verdeckt gespielt, stattdessen drei bereite Gold.
  define('rad-100', { textDe: 'Hidden. Spiele ein Gold-Gear-Token erschöpft. Ist es dein Zug und hast du dies verdeckt gespielt, spiele stattdessen drei bereite Gold-Token.',
    resolve(c) { if (c.state.active === c.controller && c.playedFrom === 'hidden') { for (let i = 0; i < 3; i++) c.E.createToken(c.state, c.controller, 'gold', 'base', { ready: true }); c.log('plays three ready Gold tokens.'); }
      else { c.E.playGold(c.state, c.controller, 1); c.log('plays a Gold token (exhausted).'); } } });

  // An Offer You Can't Refuse (Zauber laut Text): Toete ein Gear. Dessen Kontrolleur spielt ein erschoepftes Gold.
  define('rad-101', { type: 'spell', textDe: 'Aktion. Töte ein Gear. Dessen Kontrolleur spielt ein Gold-Gear-Token erschöpft.',
    targets: [{ key: 'gear', prompt: 'Choose a gear (kill).', min: 1, max: 1, cand: c => ids(c.E.gearOnBoard(c.state)) }],
    resolve(c) { const g = c.tc('gear')[0]; if (!g) return; const owner = g.controller; c.E.kill(c.state, g); c.log('kills ' + nm(c, g) + '.'); c.E.playGold(c.state, owner, 1); } });

  // Gutter Guardian: Show Off ein Hidden. Wenn du mich spielst und etwas gezeigt hast, fuege [A] hinzu.
  define('rad-103', { textDe: 'Hidden. Show Off: eine Karte mit Hidden. Wenn du mich spielst und etwas gezeigt hast, füge [A] hinzu.',
    triggers: [{ on: 'play', text: 'Played: if revealed, add [A].', condition: c => c.showed().length > 0, resolve(c) { c.E.addMana(c.state, c.controller, { any: 1 }); c.log('adds [A].'); } }] });

  // Reckless Innovator: Wenn ich erschoepft werde, waehle eines: erschoepftes Gold spielen / [C] zahlen, um 1 zu ziehen.
  define('rad-105', { textDe: 'Accelerate. Wenn ich erschöpft werde, wähle eines: Spiele ein Gold-Token erschöpft; oder bezahle [C], um 1 Karte zu ziehen.',
    triggers: [{ on: 'exhausted', text: 'Exhausted: play a Gold or pay [C] and draw.',
      steps: [c => c.askOption({ key: 'm', prompt: 'Reckless Innovator: choose one.', options: ['Play a Gold token exhausted', 'Pay [C] to draw 1 card'] }),
        c => { if (c.mem.m === 1) { if (c.canPay(chaosC) && c.pay(chaosC)) { c.draw(1); c.log('pays [C] and draws 1 card.'); } else c.log('cannot pay [C].'); }
          else { c.E.playGold(c.state, c.controller, 1); c.log('plays a Gold token (exhausted).'); } }] }] });

  // Bedeviling Stranger: Waehle ein Battlefield. Sind dort 4+ Einheiten, darfst du eine gegnerische Einheit dort auf die Hand zurueckgeben.
  define('rad-107', { textDe: 'Hidden. Wenn du mich spielst, wähle ein Battlefield. Sind dort 4 oder mehr Einheiten, darfst du eine gegnerische Einheit dort auf die Hand ihres Besitzers zurückgeben.',
    triggers: [{ on: 'play', text: 'Played: choose a battlefield; with 4+ units, return an enemy unit.', targets: [H.pickBf({ key: '_bf', prompt: 'Bedeviling Stranger: choose a battlefield.', verb: 'Choose' })],
      steps: [c => { c.mem.stub = 1; },
        c => { const bf = H.chosenBf(c, '_bf'); if (!bf) return; const us = c.E.unitsAtZone(c.state, bf); c.mem.n = us.length; if (us.length < 4) return;
          c.askCards({ key: 'r', prompt: 'Bedeviling Stranger: return an enemy unit there to its owner\'s hand (optional)?', candidates: ids(us.filter(u => RB.foe(u.controller, c.controller))), min: 0, max: 1 }); },
        c => { const u = c.E.getCard(c.state, (c.mem.r || [])[0]); if (u && /^bf/.test(u.zone)) { c.E.returnToHand(c.state, u); c.log('returns ' + nm(c, u) + ' to hand.'); } }] }] });

  // Evelynn, In Control: Disarm. Wenn ich halte und du hier eine verdeckte Karte kontrollierst, punkte 1.
  define('rad-109', { textDe: 'Disarm. Wenn ich halte und du hier eine verdeckte Karte kontrollierst, punkte 1.',
    triggers: [{ on: 'hold', text: 'Held: with a hidden card here, 1 point.', condition: c => !!c.ev.bf && c.E.hiddenCount(c.state, c.ev.bf, c.controller) > 0,
      resolve(c) { c.E.addPoints(c.state, c.controller, 1, 'Evelynn'); c.log('scores 1 (hidden card here).'); } }] });

  // Lulu, Whimsical: Wenn ich mich bewege, darfst du die Grundmacht einer anderen Einheit in diesem Zug auf 4 setzen.
  define('rad-110', { textDe: 'Wenn ich mich bewege, darfst du bewirken, dass die Grundmacht einer anderen Einheit in diesem Zug 4 wird.',
    triggers: [{ on: 'move', text: 'Moved: another unit\'s base Might becomes 4.',
      targets: [{ key: 'unit', prompt: 'Lulu: choose another unit (its base Might becomes 4, optional).', min: 0, max: 1, cand: c => ids(c.E.unitsOnBoard(c.state).filter(u => u.id !== c.cardId)) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { baseMight: 4, until: 'endOfTurn' }); c.log('sets the base Might of ' + nm(c, u) + ' to 4 (this turn).'); } } }] });

  // Ziggs, Explosive: [1], Erschoepfen: Bomb-Token an ein Battlefield. Wenn ich verteidige, darfst du ein eigenes Gear toeten, damit ich +2 Macht habe.
  define('rad-112', { textDe: '[1], Erschöpfen: Spiele einen Bomb-Gear-Token an ein Battlefield. Wenn ich verteidige, darfst du ein eigenes Gear töten, um mir +2 Macht in diesem Zug zu geben.',
    activated: [{ text: '[1], Exhaust: Bomb token to a battlefield.', cost: { exhaust: true, energy: 1 }, targets: [H.pickBf({ prompt: 'Ziggs: Which Battlefield gets the bomb?', verb: 'Bomb at' })], steps: [placeBomb] }],
    triggers: [{ on: 'defend', text: 'Defends: kill a friendly gear for +2 Might?',
      targets: [{ key: 'gear', prompt: 'Ziggs: kill a friendly gear (+2 Might, optional).', min: 0, max: 1, cand: c => ids(c.E.gearOnBoard(c.state).filter(g => g.controller === c.controller)) }],
      resolve(c) { const g = c.tc('gear')[0]; if (!g) return; c.E.kill(c.state, g); c.log('kills ' + nm(c, g) + '.'); if (c.card) { c.E.addMod(c.card, { might: 2, until: 'endOfTurn' }); c.log('gets +2 Might this turn.'); } } }] });

  // Angler Wyrm: Deflect. Erschoepfen: Waehle einen Gegner. Er muss eine seiner Einheiten zu meinem Battlefield bewegen.
  define('rad-113', { textDe: 'Deflect. Erschöpfen: Wähle einen Gegner. Er muss eine Einheit, die er kontrolliert, zu meinem Battlefield bewegen.',
    activated: [{ text: 'Exhaust: the opponent must move a unit to my battlefield.', cost: { exhaust: true }, condition: c => !!c.card && /^bf/.test(c.card.zone),
      steps: [c => { const w = c.card; if (!w) return; const cand = ids(c.E.unitsOnBoard(c.state).filter(u => u.controller === c.oppIdx && u.zone !== w.zone));
          c.askCards({ key: 'u', prompt: 'Angler Wyrm: Move one of your units to ' + c.E.bfName(c.state, w.zone) + '.', candidates: cand, min: 1, max: 1, player: c.oppIdx }); },
        c => { const w = c.card, u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (!w || !u || !/^bf/.test(w.zone)) return;
          if (c.E.moveUnit(c.state, u, w.zone, {})) c.log('forces the opponent to move ' + nm(c, u) + ' to ' + c.E.bfName(c.state, w.zone) + '.'); }] }] });

  // Riven, Deserter: Wird eine andere eigene Einheit erschoepft, +1 Macht (Zug). Erschoepfe eine eigene Einheit: Mache eine Einheit bereit (einmal je Zug).
  define('rad-114', { textDe: 'Wenn eine andere eigene Einheit erschöpft wird, erhalte ich +1 Macht in diesem Zug. Erschöpfe eine eigene Einheit: Mache eine Einheit bereit. Nur einmal je Zug.',
    triggers: [{ on: 'exhausted', who: 'you', text: 'Another friendly unit exhausted: +1 Might.',
      condition: c => c.ev.cardId !== c.cardId && c.E.isUnit(c.E.getCard(c.state, c.ev.cardId)),
      resolve(c) { if (c.card) { c.E.addMod(c.card, { might: 1, until: 'endOfTurn' }); c.log('gets +1 Might this turn.'); } } }],
    activated: [{ text: 'Exhaust a friendly unit: Ready a unit.', cost: {}, oncePerTurn: true,
      targets: [{ key: 'ex', cost: true, costAction: 'exhaust', prompt: 'Riven: exhaust a friendly unit.', min: 1, max: 1, cand: c => ids(friendly(c).filter(u => !u.exhausted)) }, unitAny(1, 'Riven: choose a unit (Ready it).')],
      resolve(c) { const u = c.tc('unit')[0]; if (u && c.E.readyCard(c.state, u, c.controller)) c.log('readies ' + nm(c, u) + ' ready.'); } }] });

  // Transpositionist: [C], Erschoepfen: Gib eine eigene Einheit auf die Hand zurueck. Du darfst eine Einheit mit weniger Macht (als diese hatte) ohne Kosten spielen.
  define('rad-115', { textDe: '[C], Erschöpfen: Gib eine eigene Einheit auf die Hand zurück. Du darfst eine Einheit mit weniger Macht als diese Einheit hatte unter Ignorieren ihrer Kosten spielen.',
    activated: [{ text: '[C], Exhaust: return a friendly unit to hand, then play a unit with less Might for free.', cost: { exhaust: true, power: 1, domains: ['Chaos'] },
      targets: [{ key: 'unit', prompt: 'Transpositionist: choose a friendly unit (return to hand).', min: 1, max: 1, cand: c => ids(friendly(c)) }],
      steps: [c => { const u = c.tc('unit')[0]; if (!u) return; c.mem.mt = c.E.getMight(c.state, u); c.E.returnToHand(c.state, u); c.log('returns ' + nm(c, u) + ' to hand.');
          const cand = c.me.hand.filter(h => defs[h.defId].type === 'unit' && (defs[h.defId].might || 0) < c.mem.mt);
          c.askCards({ key: 'p', prompt: 'Transpositionist: Play a unit with Might under ' + c.mem.mt + ' for free (optional)?', candidates: ids(cand), min: 0, max: 1 }); },
        c => { const h = c.E.getCard(c.state, (c.mem.p || [])[0]); if (h && h.zone === 'hand' && c.playFree(h, { ignoreEnergy: true, ignorePower: true }) !== false) c.log('plays ' + nm(c, h) + ' without paying costs.'); }] }] });

})(typeof globalThis !== 'undefined' ? globalThis : this);
