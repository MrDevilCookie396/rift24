(function (root) { const RB = root.RB = root.RB || {};
  // Radiance (RAD), Gruppe mind. Jede Karte mit RB.Cards.define('rad-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md ("Radiance") und docs/AGENT_BRIEF_CARDS.md.
  // [Deploy], [Disarm N] und [Show Off] liest cards.js aus dem Kartentext (Beweis-Karten: cards.rad.core.js). Typ-Korrekturen der Rohdaten: docs/RULES_RAD.md, per define(code, { type: ... }).
  // Offene Karten: node tools/todo-cards.js RAD <Gruppe>   (Engine-Wuensche: test/requests/rad.mind.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;
  const nm = (c, u) => c.E.cardName(u);
  const isMech = (state, u) => EE().cardTags(state, u).indexOf('Mech') >= 0;
  const myUnits = c => c.E.unitsOnBoard(c.state).filter(u => u.controller === c.controller);
  const myGearOnBoard = c => c.E.gearOnBoard(c.state).filter(g => g.controller === c.controller);

  // Coalesced Energy (Raw "Zauber" mit Macht 4 -> Einheit): Am Ende deines Zuges recycle alle deine Runen, dann channele 4 Runen erschoepft.
  define('rad-016', { type: 'unit', textDe: 'Am Ende deines Zuges: Recycle alle deine Runen, dann channele 4 Runen erschöpft.',
    triggers: [{ on: 'endOfTurn', who: 'you', text: 'End of turn: recycle all Runes, then channel 4 Runes exhausted.',
      resolve(c) { const n = c.me.runes.length; for (let i = 0; i < n; i++) c.E.recycleRune(c.state, c.controller); c.E.channel(c.state, c.controller, 4, true); c.log('recycles ' + n + ' runes and channels 4 runes exhausted.'); } }] });

  // High Note: Reaction. Eine Einheit erhaelt -Macht in Hoehe der Anzahl deiner erschoepften Einheiten (diesen Zug).
  define('rad-048', { textDe: 'Reaction. Eine Einheit erhält in diesem Zug -Macht in Höhe der Anzahl deiner erschöpften Einheiten.',
    targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; const n = myUnits(c).filter(x => x.exhausted).length;
      if (n > 0) { c.E.addMod(u, { might: -n, until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' -' + n + ' Might (this turn).'); } } });

  // Parallel Convergence: Zusatzkosten: gib eine eigene Einheit auf die Hand zurueck. 5 Schaden an eine Einheit auf einem Battlefield.
  define('rad-051', { textDe: 'Zusatzkosten: Nimm eine eigene Einheit auf die Hand zurück. Füge einer Einheit auf einem Battlefield 5 Schaden zu.',
    targets: [{ key: 'ret', cost: true, costAction: 'returnToHand', prompt: 'Parallel Convergence: choose a friendly unit (return to hand).', min: 1, max: 1, cand: c => ids(friendly(c)) }, unitAtBf],
    resolve(c) { const u = c.tc('unit')[0]; if (u) c.damage(u, 5); } });

  // Resource Extractor: Deploy. Am Ende deines Zuges: Kontrollierst du dieses Battlefield, spiele ein Gold-Token erschoepft.
  define('rad-052', { textDe: 'Deploy. Am Ende deines Zuges: Wenn du dieses Battlefield kontrollierst, spiele ein Gold-Gear-Token erschöpft.',
    triggers: [{ on: 'endOfTurn', who: 'you', text: 'End of turn: if you control this battlefield, play a Gold (exhausted).',
      condition: c => { const g = c.card || c.src; if (!g || !/^bf/.test(g.zone)) return false; const bf = c.E.getBf(c.state, g.zone); return !!bf && bf.controller === c.controller; },
      resolve(c) { c.E.playGold(c.state, c.controller, 1); c.log('plays a Gold (exhausted).'); } }] });

  // Strigian Oracle: Wenn ich erschoepft werde, Predict.
  define('rad-053', { textDe: 'Wenn ich erschöpft werde: Predict.',
    triggers: [{ on: 'exhausted', text: 'I become exhausted: Predict.', steps: H.predictSteps(1, 'p') }] });

  // Clanging Sentry: Deine Mechs haben Disarm.
  define('rad-055', { textDe: 'Deine Mechs haben Disarm.',
    grants: (state, src, t) => (EE().isUnit(t) && t.controller === src.controller && isMech(state, t) ? ['Disarm'] : null) });

  // Improvised Projectile (Raw "Gear", Text ist ein Einmal-Effekt mit [Action] -> Zauber): waehle ein eigenes Gear; Schaden = dessen Energiekosten an eine Einheit auf einem Battlefield.
  define('rad-056', { type: 'spell', textDe: 'Aktion. Wähle ein eigenes Gear. Füge einer Einheit auf einem Battlefield Schaden in Höhe der Energiekosten des Gears zu.',
    targets: [{ key: 'gear', prompt: 'Improvised Projectile: choose a friendly gear (damage = Energy cost).', min: 1, max: 1, cand: c => ids(myGearOnBoard(c)) }, unitAtBf],
    resolve(c) { const g = c.tc('gear')[0], u = c.tc('unit')[0]; if (!g || !u) return; const n = defs[g.defId].energy || 0;
      if (n > 0) c.damage(u, n); c.log('deals ' + nm(c, u) + ' ' + n + ' damage (Energy cost of ' + nm(c, g) + ').'); } });

  // Piltovan Guidebot: Wenn du eine Karte spielst, darf meine Grundmacht in diesem Zug den Energiekosten dieser Karte entsprechen.
  define('rad-057', { textDe: 'Wenn du eine Karte spielst, darf meine Grundmacht in diesem Zug gleich den Energiekosten dieser Karte werden.',
    triggers: [{ on: 'played', who: 'you', text: 'Card played: base Might = Energy cost?',
      steps: [c => c.askMay({ key: 'm', prompt: 'Piltovan Guidebot: base Might this turn equals the Energy cost (' + (c.ev.energyCost || 0) + ') of the played card?' }),
        c => { if (!c.yes('m') || !c.card) return; const n = c.ev.energyCost || 0; c.E.addMod(c.card, { baseMight: n, until: 'endOfTurn' }); c.log('sets the base Might of ' + nm(c, c.card) + ' to ' + n + ' (this turn).'); }] }] });

  // Riptide Mage: Accelerate. Wenn du mich spielst, gib einer gegnerischen Einheit -3 Macht in diesem Zug.
  define('rad-058', { textDe: 'Accelerate. Wenn du mich spielst: Eine gegnerische Einheit erhält -3 Macht in diesem Zug.',
    triggers: [{ on: 'play', text: 'Played: an enemy unit gets -3 Might.',
      targets: [{ key: 'unit', prompt: 'Riptide Mage: choose an enemy unit (-3 Might).', min: 1, max: 1, cand: c => ids(enemy(c)) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: -3, until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' -3 Might (this turn).'); } } }] });

  // The Empyrean: Show Off eine Karte. Wenn du mich spielst und etwas gezeigt hast: Predict in Hoehe der Powerkosten, dann ziehe 2.
  const predictN = key => [
    c => { const sh = c.showed()[0], n = sh ? Math.max(0, sh.power || 0) : 0; c.mem[key + '_n'] = n; const top = c.E.peekTop(c.state, c.controller, n); c.mem[key + '_all'] = top.map(x => x.id); if (!top.length) return;
      c.askCards({ key: key + '_rec', prompt: 'Predict ' + n + ': Which of the top cards are recycled? (The rest stay on top.)', candidates: top.map(x => x.id), min: 0, max: top.length, cards: top.map(x => ({ id: x.id, defId: x.defId })) }); },
    c => { const all = c.mem[key + '_all'] || []; if (!all.length) return; const rec = c.mem[key + '_rec'] || [];
      for (const id of rec) { const x = c.E.getCard(c.state, id); if (x && x.zone === 'deck') c.E.recycleCard(c.state, x); }
      if (rec.length) c.log('recycles ' + rec.length + ' card(s) (Predict).');
      const rest = all.filter(id => rec.indexOf(id) < 0 && (c.E.getCard(c.state, id) || {}).zone === 'deck'); c.mem[key + '_rest'] = rest;
      if (rest.length > 1) c.askCards({ key: key + '_top', prompt: 'Predict: which card goes on top?', candidates: rest, min: 1, max: 1, cards: rest.map(id => { const x = c.E.getCard(c.state, id); return { id: x.id, defId: x.defId }; }) }); },
    c => { const rest = c.mem[key + '_rest'] || []; if (rest.length > 1) { const top = (c.mem[key + '_top'] || [])[0] || rest[0]; c.E.putOnTop(c.state, c.controller, [top].concat(rest.filter(id => id !== top))); }
      c.draw(2); c.log('draws 2 cards.'); }
  ];
  define('rad-060', { textDe: 'Show Off: eine Karte. Wenn du mich spielst und etwas gezeigt hast: Predict in Höhe der Powerkosten der gezeigten Karte, dann ziehe 2 Karten.',
    triggers: [{ on: 'play', text: 'Played: Predict (Power cost of the revealed card), then Draw 2.', condition: c => c.showed().length > 0, steps: predictN('p') }] });

  // Ekko, Ingenious: Zusatzkosten: gib eine andere eigene Einheit auf die Hand zurueck. Ganking.
  define('rad-061', { textDe: 'Zusatzkosten: Nimm eine eigene Einheit auf die Hand zurück. Ganking.',
    targets: [{ key: 'ret', cost: true, costAction: 'returnToHand', prompt: 'Ekko: choose a friendly unit (return to hand).', min: 1, max: 1, cand: c => ids(friendly(c)) }] });

  // Scrutinizing Scope: [1],[T]: Der Gegner rät einen Kartentyp, deine oberste Karte wird aufgedeckt: passt der Typ, recycle sie, sonst ziehe sie.
  const TYPES = ['unit', 'gear', 'spell'], TYPE_DE = ['Unit', 'Gear', 'Spell'];
  define('rad-064', { type: 'gear', textDe: '[1], Erschöpfen: Ein Gegner rät einen Kartentyp (Einheit, Gear, Zauber). Decke deine oberste Karte auf: hat sie diesen Typ, recycle sie, sonst ziehe sie.',
    activated: [{ text: '[1], Exhaust: the opponent guesses a card type; reveal the top card.', cost: { exhaust: true, energy: 1 },
      steps: [c => c.askOption({ key: 'g', player: c.oppIdx, prompt: 'Scrutinizing Scope: what card type is the top card of the opponent\'s deck?', options: TYPE_DE }),
        c => { const guess = TYPES[c.mem.g || 0], top = c.E.revealTop(c.state, c.controller, 1)[0]; if (!top) return;
          const t = defs[top.defId].type; c.log('reveals ' + nm(c, top) + ' on (' + TYPE_DE[TYPES.indexOf(t)] + '), tip: ' + TYPE_DE[TYPES.indexOf(guess)] + '.');
          if (t === guess) { c.E.recycleCard(c.state, top); c.log('recycles the card (guessed right).'); } else { c.draw(1); c.log('draws the card (guessed wrong).'); } }] }] });

  // Spirit of the Forge: optionale Zusatzkosten: ein eigenes Gear zurueck auf die Hand. Dann werde ich bereit und erhalte +Macht gleich dessen Energiekosten (diesen Zug).
  define('rad-066', { textDe: 'Du darfst als Zusatzkosten ein eigenes Gear auf die Hand zurücknehmen. Wenn du mich spielst und die Zusatzkosten bezahlt hast: Mache mich bereit und ich erhalte in diesem Zug +Macht in Höhe der Energiekosten des Gears.',
    targets: [{ key: 'gear', cost: true, costAction: 'returnToHand', prompt: 'Spirit of the Forge: return a friendly gear to hand (optional additional cost)?', min: 0, max: 1, cand: c => ids(myGearOnBoard(c)) }],
    triggers: [{ on: 'play', text: 'Played, additional cost paid: Ready me, +Might equal to the gear\'s Energy cost.', condition: c => c.paidCost('gear').length > 0,
      resolve(c) { const g = c.E.getCard(c.state, c.paidCost('gear')[0]), n = g ? (defs[g.defId].energy || 0) : 0; if (!c.card) return;
        c.E.readyCard(c.state, c.card, c.controller); if (n > 0) c.E.addMod(c.card, { might: n, until: 'endOfTurn' }); c.log('readies itself and gets +' + n + ' Might (this turn).'); } }] });

  // Zero Point Inflection (Raw "Zauber", Dauertext -> Gear): Wenn du eine Karte spielst, ziehe 2. Ziehst du Karten mit 9+ anderen Karten auf der Hand: wirf die Hand ab, toete dies, ein Gegner erhaelt 1 Punkt.
  define('rad-069', { type: 'gear', textDe: 'Wenn du eine Karte spielst, ziehe 2. Wenn du Karten ziehst und danach 9 oder mehr andere Karten auf der Hand hast: Wirf deine Hand ab, töte dies, ein Gegner erhält 1 Punkt.',
    triggers: [{ on: 'played', who: 'you', text: 'Card played: Draw 2.', resolve(c) { c.draw(2); c.log('draws 2 cards.'); } },
      { on: 'draw', who: 'you', text: 'Drawn with 9+ other cards in hand: discard your hand, kill this, the opponent gains 1 point.', condition: c => c.me.hand.length >= 10 && !!c.card,
        resolve(c) { for (const k of c.me.hand.slice()) c.E.discard(c.state, c.controller, k.id); if (c.card) c.E.kill(c.state, c.card); c.E.addPoints(c.state, c.oppIdx, 1, 'Zero Point Inflection'); c.log('discards their hand, kills Zero Point Inflection; the opponent gains 1 point.'); } }] });

})(typeof globalThis !== 'undefined' ? globalThis : this);
