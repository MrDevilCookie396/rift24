(function (root) { const RB = root.RB = root.RB || {};
  // Karten der Gruppe Battlefield (Spiritforged). Jede Karte mit RB.Cards.define('sfd-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md.
  // Offene Karten: node tools/todo-cards.js SFD Battlefield
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const hereUnits = c => c.E.unitsAtZone(c.state, c.ev.bf);
  const myHere = c => hereUnits(c).filter(u => u.controller === c.controller);

  // sfd-207 Emperor's Dais: Eroberung hier: [1] zahlen + eigene Einheit hier auf die Hand -> Sand-Soldier-Token hier.
  define('sfd-207', { id: 'bf_emperors_dais', textDe: 'Wenn du hier eroberst, darfst du [1] bezahlen und eine eigene Einheit hier auf die Hand zurückgeben. Wenn du das tust, spiele einen Sand-Soldier-Token hier.',
    triggers: [{ on: 'conquer', here: true, text: 'Conquer here: pay [1], return a unit to hand?', condition: c => c.canPay({ energy: 1 }) && myHere(c).length > 0,
      steps: [c => c.askMay({ key: 'm', prompt: "Emperor's Dais: pay [1] and return a friendly unit here to hand?" }),
        c => { if (c.yes('m')) c.askCards({ key: 'u', prompt: 'Which friendly unit here returns to hand?', candidates: ids(myHere(c)), min: 1, max: 1 }); },
        c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (!c.yes('m') || !u || u.zone !== c.ev.bf || u.controller !== c.controller) return;
          if (!c.pay({ energy: 1 })) return;
          c.E.returnToHand(c.state, u); c.log('gives ' + c.E.cardName(u) + ' back to hand and plays a Sand Soldier token.');
          c.E.createToken(c.state, c.controller, 'sand_soldier', c.ev.bf, { played: true }); }] }] });

  // sfd-209 Forgotten Monument: Spieler koennen hier erst ab ihrem dritten Zug punkten.
  define('sfd-209', { id: 'bf_forgotten_monument', textDe: 'Spieler können hier erst ab ihrem dritten Zug punkten.',
    cantScore: (state, src, p, bfId) => bfId === src.zone && (state.players[p].turnCount || 0) < 3 });

  // sfd-210 Hall of Legends: Eroberung hier: [1] zahlen, Legende bereit machen.
  define('sfd-210', { id: 'bf_hall_of_legends', textDe: 'Wenn du hier eroberst, darfst du [1] bezahlen, um deine Legende bereit zu machen.',
    triggers: [{ on: 'conquer', here: true, text: 'Conquer here: pay [1], ready your Legend?', condition: c => c.canPay({ energy: 1 }),
      steps: [c => c.askMay({ key: 'm', prompt: 'Hall of Legends: pay [1] and ready your Legend?' }),
        c => { if (c.yes('m') && c.pay({ energy: 1 })) { c.E.readyCard(c.state, c.me.legend, c.controller); c.log('readies the Legend.'); } }] }] });

  // sfd-212 Minefield: Eroberung hier: oberste 2 Karten des Main Decks in den Trash.
  define('sfd-212', { id: 'bf_minefield', textDe: 'Wenn du hier eroberst, lege die obersten 2 Karten deines Main Decks in deinen Trash.',
    triggers: [{ on: 'conquer', here: true, text: 'Conquer here: put the top 2 cards into the trash.', resolve(c) { c.E.burn(c.state, c.controller, 2); } }] });

  // sfd-213 Ornn's Forge: das erste eigene Nicht-Token-Gear je Zug kostet [1] weniger (Energie).
  define('sfd-213', { id: 'bf_ornns_forge', textDe: 'Solange du dieses Battlefield kontrollierst, kostet das erste eigene Nicht-Token-Gear, das du pro Zug spielst, [1] weniger.',
    costAura: (state, src, p, card) => ((defs[card.defId].type === 'gear' || defs[card.defId].alsoGear) && !card.token && !((state.players[p].playedBy || {}).gear > 0) ? { energy: -1, min: 0 } : null) });

  // sfd-214 Power Nexus: Halten hier: [A][A][A][A] zahlen, 1 Punkt.
  define('sfd-214', { id: 'bf_power_nexus', textDe: 'Wenn du hier hältst, darfst du [A][A][A][A] bezahlen, um 1 Punkt zu erhalten.',
    triggers: [{ on: 'hold', here: true, text: 'Hold here: pay [A][A][A][A] for 1 point?', condition: c => c.canPay({ any: 4 }),
      steps: [c => c.askMay({ key: 'm', prompt: 'Power Nexus: pay [A][A][A][A] and gain 1 point?' }),
        c => { if (c.yes('m') && c.pay({ any: 4 })) c.E.addPoints(c.state, c.controller, 1, 'Power Nexus'); }] }] });

  // sfd-215 Ravenbloom Conservatory: Verteidigen hier: oberste Karte aufdecken; Zauber -> Hand, sonst recyceln.
  define('sfd-215', { id: 'bf_ravenbloom_conservatory', textDe: 'Wenn du hier verteidigst, decke die oberste Karte deines Main Decks auf. Ist sie ein Zauber, nimm sie auf die Hand, sonst recycle sie.',
    triggers: [{ on: 'defendAt', here: true, text: 'Defend here: reveal the top card.',
      resolve(c) { const top = c.E.revealTop(c.state, c.controller, 1)[0]; if (!top) return;
        if (defs[top.defId].type === 'spell') { c.E.moveToHand(c.state, top); c.log('reveals ' + defs[top.defId].name + ' (spell) and takes it to hand.'); }
        else { c.E.recycleCard(c.state, top); c.log('reveals ' + defs[top.defId].name + ' and recycles it.'); } } }] });

  // sfd-216 Rockfall Path: hier koennen keine Einheiten gespielt werden.
  define('sfd-216', { id: 'bf_rockfall_path', textDe: 'Einheiten können hier nicht gespielt werden.',
    playBlock: (state, src, p, card, to) => to === src.zone && defs[card.defId].type === 'unit' });

  // sfd-217 Seat of Power: Eroberung hier: ziehe 1 je anderem Battlefield, das du kontrollierst.
  define('sfd-217', { id: 'bf_seat_of_power', textDe: 'Wenn du hier eroberst, ziehe 1 Karte für jedes andere Battlefield, das du kontrollierst.',
    triggers: [{ on: 'conquer', here: true, text: 'Conquer here: Draw 1 for each other friendly battlefield.',
      resolve(c) { const n = c.state.battlefields.filter(b => b.id !== c.ev.bf && RB.ally(b.controller, c.controller)).length; if (n) c.draw(n); } }] });

  // sfd-218 Sunken Temple: Eroberung hier mit Mighty-Einheit: [1] zahlen, ziehe 1.
  define('sfd-218', { id: 'bf_sunken_temple', textDe: 'Wenn du hier mit einer oder mehreren Mighty-Einheiten eroberst, darfst du [1] bezahlen, um 1 Karte zu ziehen.',
    triggers: [{ on: 'conquer', here: true, text: 'Conquer with a Mighty unit: pay [1], Draw 1?',
      condition: c => c.canPay({ energy: 1 }) && myHere(c).some(u => c.E.isMighty(c.state, u)),
      steps: [c => c.askMay({ key: 'm', prompt: 'Sunken Temple: pay [1] and draw 1 card?' }),
        c => { if (c.yes('m') && c.pay({ energy: 1 })) c.draw(1); }] }] });

  // sfd-219 The Papertree: Halten hier: jeder Spieler channelt 1 Rune erschoepft.
  define('sfd-219', { id: 'bf_papertree', textDe: 'Wenn du hier hältst, channelt jeder Spieler 1 Rune erschöpft.',
    triggers: [{ on: 'hold', here: true, text: 'Hold here: each player channels 1 Rune exhausted.',
      resolve(c) { c.E.channel(c.state, c.controller, 1, true); for (let i = 1; i < c.state.players.length; i++) c.E.channel(c.state, (c.controller + i) % c.state.players.length, 1, true); } }] });

  // sfd-220 Treasure Hoard: Eroberung hier: [1] zahlen, Gold (erschoepft) spielen.
  define('sfd-220', { id: 'bf_treasure_hoard', textDe: 'Wenn du hier eroberst, darfst du [1] bezahlen, um ein Gold-Gear-Token erschöpft zu spielen.',
    triggers: [{ on: 'conquer', here: true, text: 'Conquer here: pay [1] for a Gold?', condition: c => c.canPay({ energy: 1 }),
      steps: [c => c.askMay({ key: 'g', prompt: 'Treasure Hoard: pay [1] and play a Gold token (exhausted)?' }),
        c => { if (c.yes('g') && c.pay({ energy: 1 })) { c.E.playGold(c.state, c.controller, 1); c.log('plays a Gold (exhausted).'); } }] }] });

  // sfd-221 Veiled Temple: Eroberung hier: eigenes Gear bereit machen; ist es Equipment, darfst du es loesen.
  define('sfd-221', { id: 'bf_veiled_temple', textDe: 'Wenn du hier eroberst, darfst du ein eigenes Gear bereit machen. Ist es ein Equipment, darfst du es lösen.',
    triggers: [{ on: 'conquer', here: true, text: 'Conquer here: ready a friendly gear?',
      targets: [{ key: 'gear', prompt: 'Veiled Temple: ready a friendly gear (optional).', min: 0, max: 1, cand: c => ids(c.E.gearOnBoard(c.state).filter(g => RB.ally(g.controller, c.controller))) }],
      steps: [c => { const g = c.tc('gear')[0]; if (!g) return; c.E.readyCard(c.state, g, c.controller); c.log('readies ' + c.E.cardName(g) + ' ready.');
          if (c.E.isEquipment(g) && g.attachedTo) c.askMay({ key: 'd', prompt: 'Veiled Temple: ' + c.E.cardName(g) + ' detach?' }); },
        c => { const g = c.tc('gear')[0]; if (g && c.yes('d') && g.attachedTo) { c.E.detach(c.state, g); c.log('detaches ' + c.E.cardName(g) + '.'); } }] }] });

  // sfd-208 Forge of the Fluft: Solange du dieses Battlefield kontrollierst, haben eigene Legenden "Exhaust: attach a friendly Equipment to a friendly unit."
  define('sfd-208', { id: 'bf_forge_of_the_fluft', textDe: 'Solange du dieses Battlefield kontrollierst, haben deine Legenden: „Erschöpfen: Lege ein Equipment, das du kontrollierst, an eine Einheit an, die du kontrollierst.“',
    grantsActivated: {
      to: (state, src, host) => defs[host.defId].type === 'legend' && RB.Engine._.E.ctrlOfSource(state, src) === host.controller,
      abilities: [{ text: 'Exhaust: attach a friendly Equipment to a friendly unit.', cost: { exhaust: true },
        targets: [H.friendlyEquipment, H.myUnit],
        resolve(c) { const g = c.tc('gear')[0], u = c.tc('unit')[0]; if (g && u && c.E.attach(c.state, g, u, c.controller)) c.log('puts ' + c.E.cardName(g) + ' an ' + c.E.cardName(u) + ' an.'); } }] } });
})(typeof globalThis !== 'undefined' ? globalThis : this);
