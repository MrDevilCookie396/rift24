(function (root) { const RB = root.RB = root.RB || {};
  // Unleashed (UNL), Gruppe bf. Jede Karte mit RB.Cards.define('unl-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md und docs/AGENT_BRIEF_CARDS.md.
  // Offene Karten: node tools/todo-cards.js UNL <Gruppe>   (Engine-Wuensche: test/requests/unl.bf.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;   // Engine-Helfer fuer statische Hooks


  const unitsHere = c => (c.src ? c.E.unitsAtZone(c.state, c.src.zone) : []);
  const isHere = (c, card) => !!card && !!c.src && card.zone === c.src.zone;
  const controls = c => !!c.src && c.E.getBf(c.state, c.src.zone).controller === c.controller;

  // unl-205 Abandoned Hall: Wenn ein Spieler einen Zauber spielt, darf er einer eigenen Einheit hier +1 Macht geben (diesen Zug).
  define('unl-205', { id: 'bf_abandoned_hall', textDe: 'Wenn ein Spieler einen Zauber spielt, darf er einer eigenen Einheit hier +1 Macht in diesem Zug geben.',
    triggers: [{ on: 'spellPlayed', who: 'any', text: 'Spell played: +1 Might for a unit here?', condition: c => unitsHere(c).some(u => u.controller === c.controller),
      steps: [c => c.askCards({ key: 'u', prompt: 'Abandoned Hall: a friendly unit here gets +1 Might (optional).', candidates: ids(unitsHere(c).filter(u => u.controller === c.controller)), min: 0, max: 1 }),
        c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (u) { c.E.addMod(u, { might: 1, until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' +1 Might (this turn).'); } }] }] });
  // unl-206 Altar of Blood: Wuerde eine Einheit hier im Kampf sterben, darf ihr Kontrolleur [A][A][A] zahlen: heilen, erschoepfen, zurueckrufen.
  define('unl-206', { id: 'bf_altar_of_blood', textDe: 'Würde eine Einheit hier im Kampf sterben, darf ihr Kontrolleur [A][A][A] bezahlen: sie wird stattdessen geheilt, erschöpft und zurückgerufen.',
    replaceDeath: (state, src, card, phase) => { const E = EE();
      if (!E.isUnit(card) || card.zone !== src.zone || !(state.showdown && state.showdown.combat && state.showdown.bf === src.zone)) return false;
      if (phase === 'apply') { if (!E.canPayFor(state, card.controller, { any: 3 })) return false; E.payFor(state, card.controller, { any: 3 }); E.saveFromDeath(state, card, 'Altar of Blood'); return true; }
      return E.canPayFor(state, card.controller, { any: 3 }) ? { ask: 'Altar of Blood: Pay [A][A][A] so ' + E.cardName(card) + ' is instead healed, exhausted and recalled?' } : false; } });
  // unl-207 Amateur Recital: Wenn du hier haeltst, darfst du eine Einheit an einem Battlefield in ihre Basis bewegen.
  define('unl-207', { id: 'bf_amateur_recital', textDe: 'Wenn du hier hältst, darfst du eine Einheit an einem Battlefield in ihre Basis bewegen.',
    triggers: [{ on: 'hold', here: true, who: 'you', text: 'You hold here: move a unit to base?',
      steps: [c => c.askCards({ key: 'u', prompt: 'Amateur Recital: move a unit at a battlefield to its base (optional).', candidates: ids(atBf(c.E.unitsOnBoard(c.state))), min: 0, max: 1 }),
        c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (u && c.E.moveUnit(c.state, u, 'base')) c.log('moves ' + c.E.cardName(u) + ' to base.'); }] }] });
  // unl-208 Black Flame Altar: Einheiten hier mit Temporary haben Shield.
  define('unl-208', { id: 'bf_black_flame_altar', textDe: 'Einheiten hier mit Temporary haben Shield.',
    grants: (state, src, t) => (t.zone === src.zone && EE().isUnit(t) && EE().hasKeyword(state, t, 'Temporary') ? ['Shield'] : []) });
  // unl-209 Dusk Rose Lab: Zu Beginn deiner Beginning-Phase darfst du eine eigene Einheit hier toeten, um 1 Karte zu ziehen.
  define('unl-209', { id: 'bf_dusk_rose_lab', textDe: 'Zu Beginn deiner Beginning-Phase darfst du eine eigene Einheit hier töten, um 1 Karte zu ziehen.',
    triggers: [{ on: 'beginning', who: 'you', text: 'Beginning Phase: kill a friendly unit here to draw?', condition: c => { const b = c.state.battlefields.find(x => x.card === c.src); return !!b && b.controller === c.controller && unitsHere(c).some(u => u.controller === c.controller); },
      steps: [c => c.askCards({ key: 'u', prompt: 'Dusk Rose Lab: kill a friendly unit here to draw 1 card (optional).', candidates: ids(unitsHere(c).filter(u => u.controller === c.controller)), min: 0, max: 1 }),
        c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (u) { c.E.kill(c.state, u); c.draw(1); c.log('kills ' + c.E.cardName(u) + ' and draws 1.'); } }] }] });
  // unl-210 Forbidding Waste: Eine Einheit hier, die allein verteidigt, hat -2 Macht.
  define('unl-210', { id: 'bf_forbidding_waste', textDe: 'Eine Einheit hier, die allein verteidigt, hat -2 Macht.',
    mightMod: (state, src, t) => (t.zone === src.zone && t.defending && !EE().unitsAtZone(state, t.zone).some(u => u !== t && u.controller === t.controller) ? -2 : 0) });
  // unl-211 Forgotten Library: Solange du es kontrollierst: Wenn du einen Zauber spielst und mindestens [4] bezahlt hast, Predict.
  define('unl-211', { id: 'bf_forgotten_library', textDe: 'Solange du dieses Battlefield kontrollierst: Wenn du einen Zauber spielst und mindestens [4] bezahlt hast, Predict.',
    triggers: [{ on: 'spellPlayed', who: 'you', text: 'Spell paid with [4]+: Predict.', condition: c => controls(c) && c.ev.spent >= 4, steps: H.predictSteps(1, 'p') }] });
  // unl-212 Frozen Fortress: Zu Beginn der Beginning-Phase jedes Spielers 1 Schaden an jede Einheit hier.
  define('unl-212', { id: 'bf_frozen_fortress', textDe: 'Zu Beginn der Beginning-Phase jedes Spielers: 1 Schaden an jede Einheit hier.',
    triggers: [{ on: 'beginning', who: 'any', text: 'Beginning Phase: 1 damage to each unit here.', condition: c => unitsHere(c).length > 0,
      resolve(c) { for (const u of unitsHere(c)) c.damage(u, 1); c.log('deals 1 damage to each unit here.'); } }] });
  // unl-213 Gardens of Becoming: Einheiten hier haben "Exhaust: gain 1 XP."
  define('unl-213', { id: 'bf_gardens_of_becoming', textDe: 'Einheiten hier haben: „Erschöpfen: Erhalte 1 XP.“',
    grantsActivated: { to: (state, src, host) => EE().isUnit(host) && host.zone === src.zone,
      abilities: [{ text: 'Exhaust: gain 1 XP.', cost: { exhaust: true }, resolve(c) { c.E.gainXP(c.state, c.controller, 1, 'Gardens of Becoming'); } }] } });
  // unl-214 Ripper's Bay: Wird eine Einheit hier auf die Hand eines Spielers zurueckgegeben, darf er [1] zahlen und 1 Rune erschoepft channeln.
  define('unl-214', { id: 'bf_rippers_bay', textDe: 'Wird eine Einheit hier auf die Hand eines Spielers zurückgegeben, darf dieser Spieler [1] bezahlen und 1 Rune erschöpft channeln.',
    triggers: [{ on: 'leave', who: 'any', text: 'Unit here returns to hand: pay [1] for 1 Rune?', condition: c => c.ev.from === (c.src && c.src.zone) && c.ev.to === 'hand' && c.ev.ctype === 'unit' && !c.ev.token,
      steps: [c => { const o = c.E.getCard(c.state, c.ev.cardId); c.mem.pl = o ? o.owner : c.controller; if (c.E.canPayFor(c.state, c.mem.pl, { energy: 1 })) c.askOption({ key: 'y', prompt: 'Ripper\'s Bay: pay [1] and channel 1 Rune exhausted?', options: ['Ja', 'No'], player: c.mem.pl }); },
        c => { if (c.mem.y === 0 && c.E.canPayFor(c.state, c.mem.pl, { energy: 1 })) { c.E.payFor(c.state, c.mem.pl, { energy: 1 }); c.E.channel(c.state, c.mem.pl, 1, true); c.log('channels 1 Rune (exhausted).'); } }] }] });
  // unl-215 Star Spring: Wenn ein Spieler hier zum ersten Mal in einem Zug eine Nicht-Token-Einheit spielt, darf er eine andere eigene Einheit hier in ihre Basis bewegen.
  define('unl-215', { id: 'bf_star_spring', textDe: 'Wenn ein Spieler hier zum ersten Mal in diesem Zug eine Nicht-Token-Einheit spielt, darf er eine andere eigene Einheit hier in ihre Basis bewegen.',
    triggers: [{ on: 'played', who: 'any', oncePerTurn: 'player', text: 'Unit played here: move another friendly unit to base?',
      condition: c => c.ev.ctype === 'unit' && isHere(c, c.E.getCard(c.state, c.ev.cardId)) && !c.E.getCard(c.state, c.ev.cardId).token,
      steps: [c => c.askCards({ key: 'u', prompt: 'Star Spring: move another friendly unit here to base (optional).', candidates: ids(unitsHere(c).filter(u => u.controller === c.controller && u.id !== c.ev.cardId)), min: 0, max: 1 }),
        c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (u && c.E.moveUnit(c.state, u, 'base')) c.log('moves ' + c.E.cardName(u) + ' to base.'); }] }] });
  // unl-216 The Academy: Wenn du hier haeltst, hat dein naechster Zauber in diesem Zug [Repeat] in Hoehe seiner Grundkosten.
  define('unl-216', { id: 'bf_the_academy', textDe: 'Wenn du hier hältst, hat dein nächster Zauber in diesem Zug Repeat in Höhe seiner Grundkosten.',
    triggers: [{ on: 'hold', here: true, who: 'you', text: 'You hold here: the next spell gets Repeat.', resolve(c) { c.E.addPlMod(c.state, c.controller, { type: 'grantRepeat', next: true }); c.log('gives the next spell Repeat.'); } }] });
  // unl-217 Trapping Grounds: Wenn du hier eroberst und mindestens 3 Ueberschussschaden zugewiesen hast, spiele einen Bird-Token.
  define('unl-217', { id: 'bf_trapping_grounds', textDe: 'Wenn du hier eroberst und mindestens 3 Überschussschaden zugewiesen hast, spiele einen Bird-Token (1 Macht, Deflect).',
    triggers: [{ on: 'conquer', here: true, who: 'you', text: 'Conquer with 3+ excess: Bird token.', condition: c => (c.ev.excess || 0) >= 3,
      resolve(c) { c.E.createToken(c.state, c.controller, 'bird', c.ev.bf, { played: true }); } }] });
  // unl-218 Valley of Idols: Wenn ein Spieler hier eine Einheit spielt, darf er [1] zahlen, um sie zu buffen.
  define('unl-218', { id: 'bf_valley_of_idols', textDe: 'Wenn ein Spieler hier eine Einheit spielt, darf er [1] bezahlen, um sie zu buffen.',
    triggers: [{ on: 'played', who: 'any', text: 'Unit played here: pay [1] to Buff?', condition: c => c.ev.ctype === 'unit' && isHere(c, c.E.getCard(c.state, c.ev.cardId)) && c.canPay({ energy: 1 }),
      steps: [c => c.askMay({ key: 'b', prompt: 'Valley of Idols: pay [1] and Buff the unit?' }), c => { const u = c.E.getCard(c.state, c.ev.cardId); if (c.yes('b') && u && c.pay({ energy: 1 })) { c.E.buffCard(c.state, u, c.controller); c.log('buffed ' + c.E.cardName(u) + '.'); } }] }] });
  // unl-219 Vaults of Helia: Wenn du hier haeltst, kosten deine Nicht-Token-Einheiten in diesem Zug [1] mehr.
  define('unl-219', { id: 'bf_vaults_of_helia', textDe: 'Wenn du hier hältst, kosten deine Nicht-Token-Einheiten in diesem Zug [1] mehr.',
    triggers: [{ on: 'hold', here: true, who: 'you', text: 'You hold here: units cost [1] more this turn.', resolve(c) { c.E.addPlMod(c.state, c.controller, { type: 'unitCostUp', n: 1 }); c.log('Non-token units cost [1] more this turn.'); } }] });
})(typeof globalThis !== 'undefined' ? globalThis : this);
