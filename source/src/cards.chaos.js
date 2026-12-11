(function (root) { const RB = root.RB = root.RB || {};
  // Karten der Domaene Chaos (Origins). Phase B: jede Karte mit RB.Cards.define('ogn-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und
  // Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md. Offene Karten: node tools/todo-cards.js Chaos
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;

  // ---- REFERENZKARTEN (Phase A): Kontrollwechsel, Spielen aus dem Trash, Deathknell ----
  // Possession: Action, uebernimmt die Kontrolle ueber eine gegnerische Einheit auf einem Battlefield und ruft sie zurueck (in deine Basis).
  define('ogn-203', { textDe: 'Action: Wähle eine gegnerische Einheit auf einem Battlefield. Übernimm die Kontrolle über sie und rufe sie zurück.',
    targets: [{ key: 'unit', prompt: 'Choose an enemy unit at a battlefield.', min: 1, max: 1, cand: c => ids(atBf(enemy(c))) }],
    resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.takeControl(c.state, u, c.controller); } });
  // The Harrowing: spiele eine Einheit aus dem Trash und ignoriere die ENERGIE-Kosten (Power bleibt) -> ctx.canPlay / ctx.playFree.
  define('ogn-198', { textDe: 'Spiele eine Einheit aus deinem Trash, ignoriere ihre Energiekosten (Power musst du zahlen).',
    steps: [c => c.askCards({ key: 'u', prompt: 'Choose a unit from your trash.', min: 1, max: 1,
      candidates: ids(c.me.trash.filter(x => defs[x.defId].type === 'unit' && c.canPlay(x, { ignoreEnergy: true, to: 'base' }))) }),
    c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (u && u.zone === 'trash') c.playFree(u, { ignoreEnergy: true, to: 'base' }); }] });
  // Undercover Agent: Deathknell = Trigger auf 'death' mit deathknell:true (Karthus verdoppelt ihn). who ist hier 'self' (Standard fuer death).
  define('ogn-178', { textDe: 'Deathknell: Wirf 2 Karten ab, dann ziehe 2.',
    triggers: [{ on: 'death', deathknell: true, text: 'Deathknell: Discard 2, then Draw 2.',
      steps: [c => c.askCards({ key: 'disc', prompt: 'Choose up to 2 cards in hand to discard.', candidates: ids(c.me.hand), min: Math.min(2, c.me.hand.length), max: 2 }),
        c => { for (const id of (c.mem.disc || [])) c.E.discard(c.state, c.controller, id); c.draw(2); }] }] });

  // ---- PHASE B: Chaos ----
  const isBf = z => z === 'bf0' || z === 'bf1';
  const unitDef = x => defs[x.defId].type === 'unit';
  const myGear = c => c.E.gearOnBoard(c.state).filter(g => g.controller === c.controller);
  const bounceable = c => ids(atBf(c.E.unitsOnBoard(c.state)));
  const cardView = list => list.map(x => ({ id: x.id, defId: x.defId }));
  // Ziele fuer "Unit from a battlefield to base" (Vilemaw's Lair sperrt das)
  const movableToBase = c => ids(atBf(c.E.unitsOnBoard(c.state)).filter(u => !c.E.blocksMoveToBase(c.state, u)));
  // Zielorte einer Effekt-Bewegung: Basis -> Battlefield, Battlefield -> Basis (oder Battlefield -> Battlefield mit Ganking)
  function moveDests(c, u) {
    const st = c.state, out = [];
    if (u.zone === 'base') { for (const b of st.battlefields) out.push(b.id); return out; }
    if (!c.E.blocksMoveToBase(st, u)) out.push('base');
    if (c.E.hasKeyword(st, u, 'Ganking')) for (const b of st.battlefields) if (b.id !== u.zone) out.push(b.id);
    return out;
  }
  const zoneName = (c, z) => z === 'base' ? 'Base' : c.E.bfName(c.state, z);

  // Cemetery Attendant: beim Spielen eine Einheit aus dem Trash auf die Hand.
  define('ogn-165', { textDe: 'Wenn du sie spielst: nimm eine Einheit aus deinem Trash auf die Hand.',
    triggers: [{ on: 'play', text: 'Return a unit from your trash to your hand.',
      targets: [{ key: 'unit', prompt: 'Choose a unit from your trash.', min: 1, max: 1, cand: c => c.me.trash.filter(unitDef).map(x => x.id) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u && u.zone === 'trash') { c.E.moveToHand(c.state, u); c.log('takes ' + c.E.cardName(u) + ' from the trash to hand.'); } } }] });

  // Ember Monk: spielst du eine Karte aus Hidden, +2 Macht in diesem Zug.
  define('ogn-167', { textDe: 'Wenn du eine Karte aus Hidden spielst: +2 Macht in diesem Zug.',
    triggers: [{ on: 'played', text: 'Card played from Hidden: +2 Might.', condition: c => !!c.ev.fromHidden,
      resolve(c) { if (c.card) c.E.addMod(c.card, { might: 2, until: 'endOfTurn' }); } }] });

  // Fight or Flight: Hidden/Action, eine Einheit von einem Battlefield in ihre Basis bewegen.
  define('ogn-168', { textDe: 'Hidden, Action: Bewege eine Einheit von einem Battlefield in ihre Basis.',
    targets: [{ key: 'unit', prompt: 'Choose a unit at a battlefield.', min: 1, max: 1, cand: movableToBase }],
    resolve(c) { const u = c.tc('unit')[0]; if (u && isBf(u.zone)) c.E.moveUnit(c.state, u, 'base', { effect: true }); } });

  // Rebuke: Action, eine Einheit auf einem Battlefield geht auf die Hand ihres Besitzers.
  define('ogn-172', { textDe: 'Action: Eine Einheit auf einem Battlefield geht auf die Hand ihres Besitzers.', targets: [unitAtBf],
    resolve(c) { const u = c.tc('unit')[0]; if (u && isBf(u.zone)) { c.log('returns ' + c.E.cardName(u) + ' to hand.'); c.E.returnToHand(c.state, u); } } });

  // Ride the Wind: Action, eigene Einheit bewegen (normale Bewegungsregeln) und bereit machen.
  define('ogn-173', { textDe: 'Action: Bewege eine eigene Einheit und mache sie bereit.', targets: [H.unitWithDest(friendlyUnit, moveDests), H.pickDest('unit', moveDests, { prompt: 'Where should the unit be moved?' })],
    steps: [c => {
      const u = c.tc('unit')[0]; if (!u) return;
      const to = (c.choices._dest || [])[0];
      if (to && moveDests(c, u).indexOf(to) >= 0) c.E.moveUnit(c.state, u, to, { effect: true });
      if (u.exhausted) c.E.readyCard(c.state, u, c.controller);
    }] });

  // Stealthy Pursuer: zieht eine eigene Einheit von meinem Ort weg, darf ich mit.
  const pursuerHere = c => !!c.card && (isBf(c.card.zone) || c.card.zone === 'base');
  define('ogn-177', { textDe: 'Wenn sich eine eigene Einheit von meinem Ort wegbewegt, darf ich mit ihr bewegt werden.',
    triggers: [{ on: 'move', who: 'you', text: 'Move along with the unit?',
      condition: c => pursuerHere(c) && c.ev.cardId !== c.card.id && c.ev.from === c.card.zone && c.ev.to !== c.card.zone,
      steps: [c => { if (pursuerHere(c) && c.card.zone === c.ev.from) c.askMay({ key: 'go', prompt: 'Move the unit to ' + zoneName(c, c.ev.to) + ' with Stealthy Pursuer?' }); },
        c => {
          if (!c.yes('go') || !pursuerHere(c) || c.card.zone !== c.ev.from) return;
          if (c.ev.to === 'base' && c.E.blocksMoveToBase(c.state, c.card)) return;
          if (c.E.moveUnit(c.state, c.card, c.ev.to, { effect: true })) c.E.joinAttack(c.state, c.card);   // schliesst sich einem laufenden Angriff an (Helper statt Flag-Schreiben)
        }] }] });

  // Acceptable Losses: jeder Spieler toetet eines seiner Gear.
  define('ogn-179', { textDe: 'Action: Jeder Spieler tötet eines seiner Gear.',
    steps: [c => c.askCards({ key: 'mine', prompt: 'Choose one of your gear to kill.', candidates: ids(myGear(c)), min: 1, max: 1 }),
      c => { const g = c.E.gearOnBoard(c.state).filter(x => x.controller === c.oppIdx); c.askCards({ key: 'theirs', player: c.oppIdx, prompt: 'Choose one of your gear to kill.', candidates: ids(g), min: 1, max: 1 }); },
      c => { for (const id of (c.mem.mine || []).concat(c.mem.theirs || [])) { const g = c.E.getCard(c.state, id); if (g && c.E.isGear(g)) { c.log('kills ' + c.E.cardName(g) + '.'); c.E.kill(c.state, g); } } }] });

  // Fading Memories: Einheit auf einem Battlefield oder Gear erhaelt Temporary (permanent, bis sie stirbt).
  define('ogn-180', { textDe: 'Gib einer Einheit auf einem Battlefield oder einem Gear Temporary (sie stirbt zu Beginn der Beginning-Phase ihres Kontrolleurs, vor dem Punkten).',
    targets: [{ key: 'x', prompt: 'Choose a unit at a battlefield or a gear.', min: 1, max: 1, cand: c => ids(atBf(c.E.unitsOnBoard(c.state)).concat(c.E.gearOnBoard(c.state))) }],
    resolve(c) { const t = c.tc('x')[0]; if (t) { c.E.addMod(t, { keywords: ['Temporary'], until: 'permanent' }); c.log('gives ' + c.E.cardName(t) + ' Temporary.'); } } });

  // Pack of Wonders: [E] anderes eigenes Gear, Einheit oder verdeckte Karte auf die Hand des Besitzers.
  define('ogn-181', { textDe: 'Erschöpfen: Nimm ein anderes eigenes Gear, eine andere eigene Einheit oder eine eigene verdeckte Karte auf die Hand ihres Besitzers.',
    activated: [{ text: 'Exhaust: return a friendly gear, unit or hidden card to hand.', cost: { exhaust: true },
      targets: [{ key: 'x', prompt: 'Choose another friendly gear, a unit or a hidden card.', min: 1, max: 1,
        cand: c => ids(friendly(c).concat(myGear(c)).concat(c.E.hiddenCards(c.state).filter(h => h.owner === c.controller && h.controller === c.controller)).filter(x => x.id !== c.cardId)) }],
      resolve(c) { const t = c.tc('x')[0]; if (t) { c.log('returns ' + (t.zone === 'hidden' ? 'a hidden card' : c.E.cardName(t)) + ' to hand.'); c.E.returnToHand(c.state, t); } } }] });

  // Scrapheap: beim Spielen, Abwerfen oder Toeten ziehe 1.
  define('ogn-182', { textDe: 'Wenn dies gespielt, abgeworfen oder getötet wird: ziehe 1 Karte.',
    triggers: [{ on: 'play', text: 'Played: Draw 1.', resolve(c) { c.draw(1); } },
      { on: 'discard', text: 'Discarded: Draw 1.', resolve(c) { c.draw(1); } },
      { on: 'death', text: 'Killed: Draw 1.', resolve(c) { c.draw(1); } }] });

  // Stacked Deck: oberste 3 ansehen, 1 auf die Hand, Rest recyceln.
  define('ogn-183', { textDe: 'Action: Sieh dir die obersten 3 Karten deines Hauptdecks an. Nimm 1 auf die Hand und recycle den Rest.',
    steps: [c => {
      const cards = c.E.lookTop(c.state, c.controller, 3); c.mem.ids = ids(cards); if (!cards.length) return;
      c.askCards({ key: 'pick', prompt: 'Choose 1 card for your hand (the rest is recycled).', candidates: c.mem.ids, min: 1, max: 1, cards: cardView(cards) });
    }, c => {
      const pick = (c.mem.pick || [])[0];
      for (const id of (c.mem.ids || [])) { const x = c.E.getCard(c.state, id); if (!x || x.zone !== 'deck') continue; if (id === pick) c.E.moveToHand(c.state, x); else c.E.recycleCard(c.state, x); }
    }] });

  // The Syren: [1],[E]: eigene Einheit von einem Battlefield in die Basis.
  define('ogn-184', { textDe: '[1], Erschöpfen: Bewege eine eigene Einheit von einem Battlefield in ihre Basis.',
    activated: [{ text: '[1], Exhaust: friendly unit to base.', cost: { exhaust: true, energy: 1 },
      targets: [{ key: 'unit', prompt: 'Choose a friendly unit at a battlefield.', min: 1, max: 1, cand: c => ids(atBf(friendly(c)).filter(u => !c.E.blocksMoveToBase(c.state, u))) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u && isBf(u.zone)) c.E.moveUnit(c.state, u, 'base', { effect: true }); } }] });

  // Treasure Trove: beim Verlassen ziehe 1 und channele 1 Rune erschoepft; [C],[T]: toete dies.
  define('ogn-186', { textDe: 'Wenn dies das Brett verlässt: ziehe 1 und channele 1 Rune erschöpft. [C], Erschöpfen: Töte dies.',
    triggers: [{ on: 'leave', text: 'Leaves the board: Draw 1, channel 1 Rune exhausted.', resolve(c) { c.draw(1); c.E.channel(c.state, c.controller, 1, true); } }],
    activated: [{ text: '[C], Exhaust: kill this.', cost: { exhaust: true, power: 1, domains: ['Chaos'] },   // [C] = 1 Chaos-Power (Review Phase C)
      resolve(c) { const g = c.E.getCard(c.state, c.cardId); if (g && g.zone === 'base') { c.log('kills ' + c.E.cardName(g) + '.'); c.E.kill(c.state, g); } } }] });

  // Whirlwind: beginnend mit dem naechsten Spieler darf jeder Spieler eine Einheit auf die Hand ihres Besitzers schicken.
  define('ogn-187', { textDe: 'Beginnend mit dem nächsten Spieler darf jeder Spieler eine Einheit auf die Hand ihres Besitzers zurückschicken.',
    steps: [c => c.askCards({ key: 'w0', player: c.oppIdx, prompt: 'Whirlwind: do you want to send a unit to its owner\'s hand?', candidates: ids(c.E.unitsOnBoard(c.state)), min: 0, max: 1 }),
      c => { const u = c.E.getCard(c.state, (c.mem.w0 || [])[0]); if (u) { c.log('returns ' + c.E.cardName(u) + ' to hand.'); c.E.returnToHand(c.state, u); }
        c.askCards({ key: 'w1', prompt: 'Whirlwind: do you want to send a unit to its owner\'s hand?', candidates: ids(c.E.unitsOnBoard(c.state)), min: 0, max: 1 }); },
      c => { const u = c.E.getCard(c.state, (c.mem.w1 || [])[0]); if (u && c.E.isUnit(u) && (u.zone === 'base' || isBf(u.zone))) { c.log('returns ' + c.E.cardName(u) + ' to hand.'); c.E.returnToHand(c.state, u); } }] });

  // Zaunite Bouncer: beim Spielen eine andere Einheit auf einem Battlefield auf die Hand ihres Besitzers.
  define('ogn-188', { textDe: 'Wenn du sie spielst: schicke eine andere Einheit auf einem Battlefield auf die Hand ihres Besitzers.',
    triggers: [{ on: 'play', text: 'Another unit at a battlefield to its owner\'s hand.',
      targets: [{ key: 'unit', prompt: 'Choose another unit at a battlefield.', min: 1, max: 1, cand: c => bounceable(c).filter(id => id !== c.cardId) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u && isBf(u.zone)) { c.log('returns ' + c.E.cardName(u) + ' to hand.'); c.E.returnToHand(c.state, u); } } }] });

  // Kayn, Unleashed: hat er sich in diesem Zug zweimal bewegt, nimmt er keinen Schaden.
  define('ogn-189', { textDe: 'Ganking. Hast du dich in diesem Zug zweimal bewegt, erhältst du keinen Schaden.',
    preventDamage(state, target) { return (target.moves || 0) >= 2; } });

  // Kog'Maw, Caustic: Deathknell, 4 Schaden an alle Einheiten an meinem Battlefield.
  define('ogn-190', { textDe: 'Deathknell: 4 damage to all units at my battlefield.',
    triggers: [{ on: 'death', deathknell: true, text: 'Deathknell: 4 damage to all units at my battlefield.',
      resolve(c) { const z = c.ev.zone; if (!isBf(z)) return; for (const u of c.E.unitsAtZone(c.state, z)) c.damage(u, 4); } }] });

  // Mindsplitter: Hand des Gegners aufdecken, eine Karte waehlen, die er abwirft.
  define('ogn-192', { textDe: 'Wenn du sie spielst: wähle einen Gegner. Er deckt seine Hand auf. Wähle eine Karte daraus, die er abwirft.',
    triggers: [{ on: 'play', text: 'The opponent reveals their hand; you choose a card for them to discard.',
      steps: [c => {
        const hand = c.E.revealHand(c.state, c.controller, c.oppIdx); if (!hand.length) return;
        c.askCards({ key: 'd', prompt: 'Choose a card for the opponent to discard.', candidates: ids(hand), min: 1, max: 1, cards: cardView(hand) });
      }, c => { const id = (c.mem.d || [])[0]; if (id) c.E.discard(c.state, c.oppIdx, id); }] }] });

  // Miss Fortune, Buccaneer: darf auf ein offenes Battlefield gespielt werden; auch eigene Einheiten duerfen das.
  define('ogn-193', { textDe: 'Du darfst sie auf ein offenes Battlefield spielen. Eigene Einheiten dürfen auf offene Battlefields gespielt werden.',
    openBattlefield: true, openAura: (state, src, card) => isBf(src.zone) || src.zone === 'base' ? defs[card.defId].type === 'unit' : false });

  // Rhasa the Sunderer: kostet 1 weniger je Karte im Trash.
  define('ogn-195', { textDe: 'Ich kosten 1 Energie weniger für jede Karte in deinem Trash.',
    costMod: c => ({ energy: -c.me.trash.length }) });

  // Soulgorger: beim Spielen darfst du eine Einheit aus dem Trash spielen, Energiekosten ignoriert.
  define('ogn-196', { textDe: 'Wenn du sie spielst: du darfst eine Einheit aus deinem Trash spielen und ihre Energiekosten ignorieren (Power zahlen).',
    triggers: [{ on: 'play', text: 'Play a unit from your trash (ignore Energy)?',
      steps: [c => c.askCards({ key: 'u', prompt: 'Choose a unit from your trash (optional).', min: 0, max: 1,
        candidates: ids(c.me.trash.filter(x => unitDef(x) && c.canPlay(x, { ignoreEnergy: true, to: 'base' }))) }),
      c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (u && u.zone === 'trash') c.playFree(u, { ignoreEnergy: true, to: 'base' }); }] }] });

  // Teemo, Scout: beim Spielen +3 Macht in diesem Zug.
  define('ogn-197', { textDe: 'Hidden. Wenn du ihn spielst: +3 Macht in diesem Zug.',
    triggers: [{ on: 'play', text: '+3 Might this turn.', resolve(c) { if (c.card) c.E.addMod(c.card, { might: 3, until: 'endOfTurn' }); } }] });

  // Tideturner: beim Spielen darf ich mit einer eigenen Einheit an einem anderen Ort die Plaetze tauschen.
  define('ogn-199', { textDe: 'Hidden. Wenn du ihn spielst: du darfst eine eigene Einheit an einem anderen Ort wählen. Tausche die Orte von ihr und mir.',
    triggers: [{ on: 'play', text: 'Swap locations with a friendly unit?',
      targets: [{ key: 'unit', anyLoc: true, prompt: 'Choose a friendly unit at another location (optional).', min: 0, max: 1,   // anyLoc: eigene Einschraenkung ("another location") hat Vorrang vor dem Hidden-Scope
        cand: c => { const me = c.card; if (!me) return []; return ids(friendly(c).filter(u => u.id !== me.id && u.zone !== me.zone
          && !(me.zone === 'base' && c.E.blocksMoveToBase(c.state, u)) && !(u.zone === 'base' && c.E.blocksMoveToBase(c.state, me)))); } }],
      resolve(c) {
        const me = c.card, u = c.tc('unit')[0]; if (!me || !u || me.zone === u.zone) return;
        const a = me.zone, b = u.zone;
        c.E.moveUnit(c.state, me, b, { effect: true }); c.E.moveUnit(c.state, u, a, { effect: true });
      } }] });

  // Twisted Fate, Gambler: beim Angriff oberste Rune aufdecken und recyceln, Wirkung nach Domaene (R=Fury, B=Mind, Y=Order).
  define('ogn-200', { textDe: 'Wenn ich angreife: decke die oberste Rune deines Rune-Decks auf und recycle sie. Fury: 2 Schaden an eine gegnerische Einheit hier und 1 an alle anderen gegnerischen Einheiten hier. Mind: ziehe 1. Order: betäube eine gegnerische Einheit.',
    triggers: [{ on: 'attack', text: 'Reveal and recycle the top Rune; effect depends on its domain.',
      steps: [c => {
        const rd = c.me.runeDeck; c.mem.dom = null; if (!rd.length) { c.log('has no Rune in their Rune Deck.'); return; }
        const dom = defs[rd[0].defId].domains[0]; c.mem.dom = dom; rd.push(rd.shift());
        c.log('reveals a ' + dom + 'rune and recycles it.');
        const here = c.E.unitsAtZone(c.state, c.ev.bf).filter(u => u.controller !== c.controller);
        if (dom === 'Mind') c.draw(1);
        else if (dom === 'Fury') c.askCards({ key: 'e', prompt: 'Choose an enemy unit here (2 damage, the others 1).', candidates: ids(here), min: 1, max: 1 });
        else if (dom === 'Order') c.askCards({ key: 'e', prompt: 'Choose an enemy unit here (Stun).', candidates: ids(here), min: 1, max: 1 });
      }, c => {
        const dom = c.mem.dom; if (dom !== 'Fury' && dom !== 'Order') return;
        const t = c.E.getCard(c.state, (c.mem.e || [])[0]); if (!t) return;
        if (dom === 'Order') { c.E.stunCard(c.state, t, c.controller); return; }
        for (const u of c.E.unitsAtZone(c.state, c.ev.bf).filter(x => x.controller !== c.controller)) c.damage(u, u.id === t.id ? 2 : 1);
      }] }] });

  // Invert Timelines: jeder Spieler wirft die Hand ab und zieht 4.
  define('ogn-201', { textDe: 'Jeder Spieler wirft seine Hand ab und zieht dann 4 Karten.',
    resolve(c) {
      for (const p of [c.controller, c.oppIdx]) for (const x of c.state.players[p].hand.slice()) c.E.discard(c.state, p, x.id);
      for (const p of [c.controller, c.oppIdx]) c.E.draw(c.state, p, 4);
    } });

  // Jinx, Rebel: wirfst du Karten ab, mache mich bereit und +1 Macht in diesem Zug.
  define('ogn-202', { textDe: 'Wenn du Karten abwirfst: mache mich bereit und gib mir +1 Macht in diesem Zug.',
    triggers: [{ on: 'discardedBatch', who: 'you', text: 'Cards discarded: Ready me, +1 Might (once per event).',
      resolve(c) { if (!c.card) return; c.E.readyCard(c.state, c.card, c.controller); c.E.addMod(c.card, { might: 1, until: 'endOfTurn' }); } }] });

  // Seal of Discord: [T]: Reaction, Add [C] (Chaos-Power).
  define('ogn-204', { textDe: 'Erschöpfen, Reaction: +1 Chaos-Power.', activated: [{ text: 'Exhaust: +1 Power.', timing: 'reaction', cost: { exhaust: true }, mana: { power: 1 } }] });

  // Yasuo, Windrider: beim dritten Bewegen in einem Zug punktest du 1.
  define('ogn-205', { textDe: 'Ganking. Wenn ich mich in diesem Zug zum dritten Mal bewege: du punktest 1.',
    triggers: [{ on: 'move', text: 'Third move: 1 point.', condition: c => c.ev.moves === 3, resolve(c) { c.E.addPoints(c.state, c.controller, 1, 'Yasuo, Windrider'); } }] });

  // ogn-194 Nocturne, Horrifying: Trigger aus dem Deck auf das 'looked'-Ereignis (Vision, Stacked Deck, Candlelit ...).
  define('ogn-194', { textDe: 'Ganking. Siehst du mich oben in deinem Deck an oder deckst mich auf: du darfst mich verbannen. Wenn du das tust, darfst du mich für [A] spielen.',
    triggers: [{ on: 'looked', who: 'you', zone: 'deck', text: 'Seen on top of the deck: banish and play for [A]?',
      condition: c => !!c.card && c.card.zone === 'deck' && c.ev.cardId === c.cardId,
      steps: [c => { if (c.card && c.card.zone === 'deck') c.askMay({ key: 'ban', prompt: 'Banish Nocturne (then play it for 1 Power)?' }); },
        c => { if (c.yes('ban') && c.card && c.card.zone === 'deck') { c.E.banish(c.state, c.card); c.log('banishes ' + c.E.cardName(c.card) + ' from the deck.'); } },
        c => { const k = c.E.getCard(c.state, c.cardId), o = { ignoreEnergy: true, ignorePower: true, to: 'base' };   // c.card ist nach dem Verbannen null
          if (c.yes('ban') && k && k.zone === 'banished' && c.canPlay(k, o) && c.canPay({ any: 1 })) c.askMay({ key: 'pl', prompt: 'Play Nocturne for 1 Power?' }); },
        c => { const k = c.E.getCard(c.state, c.cardId), o = { ignoreEnergy: true, ignorePower: true, to: 'base' }; if (c.yes('pl') && k && k.zone === 'banished' && c.canPay({ any: 1 }) && c.canPlay(k, o)) { c.pay({ any: 1 }); c.playFree(k, o); } }] }] });
})(typeof globalThis !== 'undefined' ? globalThis : this);

