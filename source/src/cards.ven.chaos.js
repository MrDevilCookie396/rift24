(function (root) { const RB = root.RB = root.RB || {};
  // Vendetta (VEN), Gruppe chaos. Jede Karte mit RB.Cards.define('ven-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md ("Vendetta") und docs/AGENT_BRIEF_CARDS.md.
  // [Empower]-Kosten, [Flow]-Kosten und "[Empowered][>] I have +N [S] / [Keywords]" liest cards.js aus dem Kartentext; die Beweis-Karten stehen in cards.ven.core.js.
  // Offene Karten: node tools/todo-cards.js VEN <Gruppe>   (Engine-Wuensche: test/requests/ven.chaos.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;   // Engine-Helfer fuer statische Hooks (grants, mightMod, costAura ... bekommen kein ctx)

  const nm = (c, u) => c.E.cardName(u);
  const zoneName = (c, z) => z === 'base' ? 'Base' : c.E.bfName(c.state, z);
  const isBoardZ = z => z === 'base' || /^bf/.test(z);
  const unitCardsIn = (c, pl) => pl.trash.filter(x => defs[x.defId].type === 'unit');
  // Zielorte einer Effekt-Bewegung: Basis -> Battlefield, Battlefield -> Basis (oder Battlefield -> Battlefield mit Ganking)
  function moveDests(c, u) {
    const st = c.state, out = [];
    if (u.zone === 'base') { for (const b of st.battlefields) out.push(b.id); return out; }
    if (!c.E.blocksMoveToBase(st, u)) out.push('base');
    if (c.E.hasKeyword(st, u, 'Ganking')) for (const b of st.battlefields) if (b.id !== u.zone) out.push(b.id);
    return out;
  }

  // ---- Tokens (nur einmal registrieren) ----
  if (!defs.tentacle) C.register({ id: 'tentacle', name: 'Tentacle', type: 'token', supertypes: ['Token'], imageUrl: 'https://wiki.leagueoflegends.com/en-us/images/RB_card_VEN-T06.png', domains: [], energy: null, power: null, might: 1, tags: ['Tentacle', 'Bilgewater'], textDe: 'Tentacle-Token (1 Macht).' });

  // Kinkou Lifeblade: Empower [2]; Empowered: +1 Macht und Ganking (alles aus dem Text gelesen).
  define('ven-093', { textDe: 'Empower [2]. Empowered: Ich habe +1 Macht und Ganking.' });

  // Mask Mother: Wenn du mich abwirfst, darfst du [1] bezahlen, um einer eigenen Einheit +2 Macht (diesen Zug) zu geben.
  define('ven-094', { textDe: 'Wenn du mich abwirfst, darfst du [1] bezahlen, um einer eigenen Einheit +2 Macht in diesem Zug zu geben.',
    triggers: [{ on: 'discard', text: 'I am discarded: pay [1] for +2 Might?', condition: c => c.canPay({ energy: 1 }) && friendly(c).length > 0,
      steps: [c => c.askMay({ key: 'p', prompt: 'Mask Mother: pay [1] to give a friendly unit +2 Might?' }),
        c => { if (c.yes('p') && c.pay({ energy: 1 })) c.askCards({ key: 'u', prompt: 'Mask Mother: choose a friendly unit (+2 Might).', candidates: ids(friendly(c)), min: 1, max: 1 }); },
        c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (u && isBoardZ(u.zone)) { c.E.addMod(u, { might: 2, until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' +2 Might (this turn).'); } }] }] });

  // Shadow Order Disciple: Wenn ich mich bewege, darfst du Burn 1, um mir +1 Macht (diesen Zug) zu geben.
  define('ven-095', { textDe: 'Wenn ich mich bewege, darfst du Burn 1, um mir +1 Macht in diesem Zug zu geben.',
    triggers: [{ on: 'move', text: 'I move: Burn 1 for +1 Might?', condition: c => !!c.card && c.me.deck.length > 0,
      steps: [c => c.askMay({ key: 'b', prompt: 'Shadow Order Disciple: Burn 1 (top card to the trash) to get +1 Might?' }),
        c => { if (c.yes('b') && c.card && c.me.deck.length) { c.E.burn(c.state, c.controller, 1); c.E.addMod(c.card, { might: 1, until: 'endOfTurn' }); c.log('gets +1 Might this turn.'); } }] }] });

  // Shadowblade Lurker: Ich koste [2] weniger fuer jede Karte mit meinem Namen in deinem Trash.
  define('ven-096', { textDe: 'Ich koste [2] weniger für jede Karte mit meinem Namen in deinem Trash.',
    costMod: c => { const n = c.me.trash.filter(x => x.defId === c.defId).length; return n ? { energy: -2 * n } : null; } });

  // Spiderling: Hidden. +1 Macht fuer jede andere eigene Einheit mit meinem Namen hier. (Deck-Regel "any number of copies": def.anyCopies, validateDeck)
  define('ven-097', { textDe: 'Hidden. Ich habe +1 Macht für jede andere eigene Einheit mit meinem Namen hier. Dein Deck darf beliebig viele Spiderlings enthalten.', anyCopies: true,
    mightMod: (state, src, t) => (t === src && isBoardZ(src.zone) ? EE().unitsAtZone(state, src.zone).filter(u => u !== src && u.controller === src.controller && u.defId === src.defId).length : 0) });

  // Stargazer: Zauber mit Flow, die du aus deinem Trash spielst, kosten [2] weniger (mindestens [1]).
  define('ven-098', { textDe: 'Zauber mit Flow, die du aus deinem Trash spielst, kosten [2] weniger (mindestens [1]).',
    costAura: (state, src, p, card, o) => (o && o.alt && o.alt.flow && defs[card.defId].type === 'spell' ? { energy: -2, min: 1 } : null) });

  // Tornado Warrior: Hidden. Wenn du mich aus verdecktem Zustand spielst, darfst du etwas hier empowern. Entempowere es am Zugende.
  define('ven-099', { textDe: 'Hidden. Wenn du mich verdeckt gespielt hast, darfst du etwas hier empowern. Entempowere es am Zugende.',
    triggers: [{ on: 'play', text: 'I come out of hidden: Empower something here?', condition: c => !!c.ev.fromHidden,
      steps: [c => { const us = c.E.unitsAtZone(c.state, c.ev.to); if (us.length) c.askCards({ key: 'u', prompt: 'Tornado Warrior: choose a unit here to Empower (optional).', candidates: ids(us), min: 0, max: 1 }); },
        c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (!u || u.zone !== c.ev.to) return;
          if (c.E.empower(c.state, u, c.controller)) c.log('empowers ' + nm(c, u) + '.');
          c.E.addMod(u, { until: 'endOfTurn', trig: { defId: c.defId, idx: 0 } }); }] }],
    modTriggers: [{ on: 'endOfTurn', who: 'any', text: 'End of turn: Tornado Warrior is disempowered.', resolve(c) { if (c.card && c.E.disempower(c.state, c.card, c.controller)) c.log('disempowers ' + nm(c, c.card) + '.'); } }] });

  // Up from the Deep: Spiele zwei 1-Macht-Tentacle-Token. Flow [3].
  define('ven-100', { textDe: 'Spiele zwei Tentacle-Token (1 Macht). Flow [3] (aus dem Trash spielbar, danach verbannt).',
    resolve(c) { for (let i = 0; i < 2; i++) c.E.createToken(c.state, c.controller, 'tentacle', 'base', { played: true }); c.log('plays two Tentacle tokens.'); } });

  // Gust Monk: Zusatzkosten [1]. Wenn du mich spielst und die Zusatzkosten bezahlt hast, verbanne eine Karte aus einem Trash, um einer Einheit Assault 2 (diesen Zug) zu geben.
  define('ven-101', { textDe: 'Du darfst [1] als Zusatzkosten zahlen. Wenn du mich spielst und die Zusatzkosten bezahlt hast, verbanne eine Karte aus einem Trash, um einer Einheit Assault 2 in diesem Zug zu geben.',
    extraCost: { energy: 1 },
    triggers: [{ on: 'play', text: 'Additional cost paid: banish a card from a trash; a unit gets Assault 2.', condition: c => c.paid,
      targets: [unitAny(1, 'Gust Monk: choose a unit (Assault 2 this turn).')],
      steps: [c => { const cs = c.state.players.reduce((a, pl) => a.concat(pl.trash), []); if (cs.length) c.askCards({ key: 't', prompt: 'Gust Monk: banish a card from a trash.', candidates: ids(cs), min: 1, max: 1 }); },
        c => { const t = c.E.getCard(c.state, (c.mem.t || [])[0]), u = c.tc('unit')[0]; if (!t || t.zone !== 'trash' || !u) return;
          c.E.banish(c.state, t); c.E.addMod(u, { keywords: ['Assault 2'], until: 'endOfTurn' }); c.log('banishes ' + nm(c, t) + ': ' + nm(c, u) + ' gains Assault 2 (this turn).'); }] }] });

  // Ravenbloom Prefect: Wenn ein Gegner ein Gear spielt, darfst du mich verbannen, um es zu verbannen.
  define('ven-102', { textDe: 'Wenn ein Gegner ein Gear spielt, darfst du mich verbannen, um es zu verbannen.',
    triggers: [{ on: 'played', who: 'opp', text: 'Opponent plays a gear: banish me to banish it?',
      condition: c => !!c.card && c.ev.ctype === 'gear' && !!c.E.getCard(c.state, c.ev.cardId) && isBoardZ(c.E.getCard(c.state, c.ev.cardId).zone),
      steps: [c => c.askMay({ key: 'b', prompt: 'Ravenbloom Prefect: banish yourself to banish the played gear?' }),
        c => { const g = c.E.getCard(c.state, c.ev.cardId); if (!c.yes('b') || !c.card || !g || !isBoardZ(g.zone) || !isBoardZ(c.card.zone)) return;
          c.E.banish(c.state, c.card); c.E.banish(c.state, g); c.log('banishes itself and ' + nm(c, g) + '.'); }] }] });

  // Shadows of the Past: Gib bis zu 2 Einheiten aus Trashes auf die Hand ihrer Besitzer zurueck.
  define('ven-103', { textDe: 'Gib bis zu 2 Einheiten aus Trashes auf die Hand ihrer Besitzer zurück.',
    steps: [c => { const cs = c.state.players.reduce((a, pl) => a.concat(unitCardsIn(c, pl)), []); if (cs.length) c.askCards({ key: 'u', prompt: 'Shadows of the Past: choose up to 2 units from trashes.', candidates: ids(cs), min: 0, max: 2 }); },
      c => { for (const id of c.mem.u || []) { const u = c.E.getCard(c.state, id); if (u && u.zone === 'trash') { c.E.moveCardTo(c.state, u, 'hand'); c.log('gives ' + nm(c, u) + ' to the hand of ' + (u.owner === c.controller ? 'dir' : 'the opponent') + ' back.'); } } }] });

  // Tail-Cloaked Matriarch: Empower [2][C]. Wenn ich Empowered werde, darfst du eine Einheit in deinem Trash (Energie <= 3, Power <= [A] = 1) ignorierend ihre Kosten in deine Basis spielen.
  define('ven-104', { textDe: 'Empower [2][C]. Wenn ich Empowered werde, darfst du eine Einheit aus deinem Trash (Energie höchstens 3, Power höchstens 1) ohne Kosten in deine Basis spielen.',
    triggers: [{ on: 'empowered', text: 'I become Empowered: play a unit from your trash to base?',
      condition: c => unitCardsIn(c, c.me).some(x => (defs[x.defId].energy || 0) <= 3 && (defs[x.defId].power || 0) <= 1),
      steps: [c => c.askCards({ key: 'u', prompt: 'Tail-Cloaked Matriarch: choose a unit from your trash (Energy <= 3, Power <= 1) to play to base for free (optional).',
          candidates: ids(unitCardsIn(c, c.me).filter(x => (defs[x.defId].energy || 0) <= 3 && (defs[x.defId].power || 0) <= 1)), min: 0, max: 1 }),
        c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (u && u.zone === 'trash') c.playFree(u, { to: 'base', ignoreEnergy: true, ignorePower: true }); }] }] });

  // Twilight Step: Bewege eine Einheit mit 3 Macht oder weniger. Flow [4][C].
  define('ven-105', { textDe: 'Bewege eine Einheit mit höchstens 3 Macht. Flow [4][C] (aus dem Trash spielbar, danach verbannt).',
    targets: [{ key: 'unit', prompt: 'Twilight Step: choose a unit with 3 Might or less.', min: 1, max: 1, cand: c => ids(c.E.unitsOnBoard(c.state).filter(u => c.E.getMight(c.state, u) <= 3 && moveDests(c, u).length)) }, H.pickDest('unit', moveDests, { prompt: 'Where should the unit be moved?' })],
    steps: [c => { const u = c.tc('unit')[0]; if (!u || !isBoardZ(u.zone)) return; const z = (c.choices._dest || [])[0];
        if (z && moveDests(c, u).indexOf(z) >= 0 && c.E.moveUnit(c.state, u, z, { effect: true })) c.log('moves ' + nm(c, u) + ' to ' + zoneName(c, z) + '.'); }] });

  // Wind and Ghosts: Aktion. Waehle eine Einheit auf einem Battlefield. Hat sie 3 Macht oder weniger, verbanne sie; sonst gib sie auf die Hand ihres Besitzers.
  define('ven-106', { textDe: 'Aktion. Wähle eine Einheit auf einem Battlefield. Hat sie höchstens 3 Macht, verbanne sie. Sonst gib sie auf die Hand ihres Besitzers zurück.', targets: [unitAtBf],
    resolve(c) { const u = c.tc('unit')[0]; if (!u || !isBoardZ(u.zone)) return;
      if (c.E.getMight(c.state, u) <= 3) { c.E.banish(c.state, u); c.log('banishes ' + nm(c, u) + '.'); } else { c.E.returnToHand(c.state, u); c.log('returns ' + nm(c, u) + ' to hand.'); } } });

  // Decree of Discord: Gib beliebig viele gegnerische Order-Einheiten mit Gesamtmacht 5 oder weniger auf die Hand ihrer Besitzer zurueck.
  const isOrder = u => defs[u.defId].domains.indexOf('Order') >= 0;
  define('ven-107', { textDe: 'Gib beliebig viele gegnerische Order-Einheiten mit Gesamtmacht 5 oder weniger auf die Hand ihrer Besitzer zurück.',
    targets: [{ key: 'units', prompt: 'Decree of Discord: choose any number of enemy Order units (total Might 5 or less).', min: 0, max: 99,
      cand: c => ids(enemy(c).filter(u => isOrder(u) && c.E.getMight(c.state, u) <= 5)),
      valid: (c, idl) => idl.reduce((s, id) => s + c.E.getMight(c.state, c.E.getCard(c.state, id)), 0) <= 5 }],
    resolve(c) { for (const u of c.tc('units')) if (isBoardZ(u.zone)) { c.E.returnToHand(c.state, u); c.log('returns ' + nm(c, u) + ' to hand.'); } } });

  // Forgotten Relic: Wenn du das spielst oder zu Beginn deiner Beginning Phase: Burn 1. Burnst du so eine Einheit, gib einer eigenen Einheit +Macht in Hoehe der Macht der gebrannten Karte (diesen Zug).
  const relic = (on, text) => ({ on, text, condition: c => !!c.card && c.me.deck.length > 0,
    steps: [c => { const b = c.E.burn(c.state, c.controller, 1)[0]; c.mem.bm = b && defs[b.defId].type === 'unit' ? (defs[b.defId].might || 0) : 0;
        if (c.mem.bm > 0 && friendly(c).length) c.askCards({ key: 'u', prompt: 'Forgotten Relic: choose a friendly unit (+' + c.mem.bm + ' Might this turn).', candidates: ids(friendly(c)), min: 1, max: 1 }); },
      c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (u && c.mem.bm > 0 && isBoardZ(u.zone)) { c.E.addMod(u, { might: c.mem.bm, until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' +' + c.mem.bm + ' Might (this turn).'); } }] });
  define('ven-108', { textDe: 'Wenn du das spielst oder zu Beginn deiner Beginning Phase: Burn 1. Burnst du so eine Einheit, gib einer eigenen Einheit +Macht in Höhe der Macht der gebrannten Karte in diesem Zug.',
    triggers: [relic('play', 'I am played: Burn 1.'), relic('beginning', 'Beginning Phase: Burn 1.')] });

  // Illaoi, Prophet of the Great Kraken: Wenn du mich spielst oder ich punkte, spiele einen 1-Macht-Tentacle-Token. Ich habe +1 Macht fuer jede eigene Token-Einheit.
  const tentacle = c => { c.E.createToken(c.state, c.controller, 'tentacle', 'base', { played: true }); c.log('plays a Tentacle token.'); };
  define('ven-109', { textDe: 'Wenn du mich spielst oder ich punkte, spiele einen Tentacle-Token (1 Macht). Ich habe +1 Macht für jede deiner Token-Einheiten.',
    mightMod: (state, src, t) => (t === src && isBoardZ(src.zone) ? EE().unitsOnBoard(state).filter(u => u.token && u.controller === src.controller).length : 0),
    triggers: [{ on: 'play', text: 'I am played: Tentacle token.', resolve: tentacle },
      { on: 'scored', who: 'you', text: 'I score: Tentacle token.', condition: c => !!c.card && !!c.ev.bf && c.ev.bf === c.card.zone && (c.ev.how === 'conquer' || c.ev.how === 'hold'), resolve: tentacle }] });

  // Mel, Defiant Soul: Empower - Wirf einen Zauber ab. Wenn ich Empowered werde, verbanne eine gegnerische Einheit auf einem Battlefield mit 3 Macht oder weniger.
  define('ven-110', { textDe: 'Empower – Wirf einen Zauber ab. Wenn ich Empowered werde, verbanne eine gegnerische Einheit auf einem Battlefield mit höchstens 3 Macht.',
    triggers: [{ on: 'empowered', text: 'I become Empowered: banish an enemy unit.',
      targets: [{ key: 'unit', prompt: 'Mel, Defiant Soul: choose an enemy unit at a battlefield with 3 Might or less (banish).', min: 1, max: 1, cand: c => ids(atBf(enemy(c)).filter(u => c.E.getMight(c.state, u) <= 3)) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u && isBoardZ(u.zone)) { c.E.banish(c.state, u); c.log('banishes ' + nm(c, u) + '.'); } } }] });

  // Minah Swiftfoot: Wenn ich mich zu einem Battlefield bewege, waehle: Jeder Spieler wirft 1 Karte ab. / Jeder Spieler zieht 1 Karte.
  define('ven-111', { textDe: 'Wenn ich mich zu einem Battlefield bewege, wähle eins: Jeder Spieler wirft 1 Karte ab. Oder: Jeder Spieler zieht 1 Karte.',
    triggers: [{ on: 'move', text: 'I move to a battlefield: each player discards 1 or each player draws 1.', condition: c => c.ev.to !== 'base',
      steps: [c => c.askOption({ key: 'm', prompt: 'Minah Swiftfoot: choose a mode.', options: ['Each player discards 1 card.', 'Each player draws 1 card.'] }),
        c => { if (c.mem.m === 1) { c.draw(1); c.E.draw(c.state, c.oppIdx, 1); c.log('makes each player draw 1 card.'); } else c.askCards({ key: 'd0', prompt: 'Minah Swiftfoot: discard 1 card.', candidates: ids(c.me.hand), min: 1, max: 1 }); },
        c => { if (c.mem.m !== 1) c.askCards({ key: 'd1', prompt: 'Minah Swiftfoot: discard 1 card.', candidates: ids(c.opp.hand), min: 1, max: 1, player: c.oppIdx }); },
        c => { if (c.mem.m === 1) return; for (const id of c.mem.d0 || []) c.E.discard(c.state, c.controller, id); for (const id of c.mem.d1 || []) c.E.discard(c.state, c.oppIdx, id); c.log('makes each player discard 1 card.'); }] }] });

  // Kharox: Empower [6][C][C]. Wenn ich Empowered werde: Der Gegner burnt 3. Dann darfst du eine Einheit aus seinem Trash waehlen und ohne Kosten spielen.
  define('ven-114', { textDe: 'Empower [6][C][C]. Wenn ich Empowered werde: Der Gegner burnt 3. Dann darfst du eine Einheit aus seinem Trash wählen und ohne Kosten spielen.',
    triggers: [{ on: 'empowered', text: 'I become Empowered: the opponent Burns 3, then play a unit from their trash.',
      steps: [c => { c.E.burn(c.state, c.oppIdx, 3); const cs = unitCardsIn(c, c.opp);
          if (cs.length) c.askCards({ key: 'u', prompt: 'Kharox: choose a unit in the opponent\'s trash to play for free (optional).', candidates: ids(cs), min: 0, max: 1, cards: cs.map(x => ({ id: x.id, defId: x.defId })) }); },
        c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (u && u.zone === 'trash') c.playFree(u, { to: 'base', ignoreEnergy: true, ignorePower: true }); }] }] });

  // Ocean Drake: Du darfst mich auf ein offenes Battlefield spielen. Wenn du mich spielst, darfst du eine Nicht-Dragon-Einheit auf die Hand ihres Besitzers zurueckgeben.
  define('ven-115', { textDe: 'Du darfst mich auf ein offenes Battlefield spielen. Wenn du mich spielst, darfst du eine Einheit, die kein Dragon ist, auf die Hand ihres Besitzers zurückgeben.', openBattlefield: true,
    triggers: [{ on: 'play', text: 'I am played: return a non-Dragon unit to hand?',
      targets: [{ key: 'unit', prompt: 'Ocean Drake: choose a unit that is not a Dragon (optional).', min: 0, max: 1, cand: c => ids(c.E.unitsOnBoard(c.state).filter(u => RB.Engine._.E.cardTags(null, u).indexOf('Dragon') < 0)) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u && isBoardZ(u.zone)) { c.E.returnToHand(c.state, u); c.log('returns ' + nm(c, u) + ' to hand.'); } } }] });


  // ---- Engine-Abschluss: Restkarten (Chaos) ----
  // Zed, Without a Sound: Wenn ich erobere, spiele einen Shadow-Clone-Token in deine Basis. [1][C]: Tausche die Orte von mir und einem eigenen Shadow Clone.
  define('ven-112', { textDe: 'Wenn ich erobere, spiele einen Shadow-Clone-Token (0 Macht) in deine Basis. Action – [1][C]: Bewege mich und einen eigenen Shadow Clone an den jeweils anderen Ort.',
    triggers: [{ on: 'conquer', who: 'self', text: 'I conquer: Shadow Clone token to base.', resolve(c) { c.E.createToken(c.state, c.controller, 'shadow_clone', 'base', { played: true }); c.log('plays a Shadow Clone token.'); } }],
    activated: [{ text: '[1][C]: swap locations with a Shadow Clone.', cost: { energy: 1, power: 1, domains: ['Chaos'] },
      targets: [{ key: 'clone', prompt: 'Zed: choose a friendly Shadow Clone (swap locations).', min: 1, max: 1, cand: c => ids(friendly(c).filter(u => u.defId === 'shadow_clone' && u.zone !== (c.card && c.card.zone))) }],
      resolve(c) { const me = c.card, cl = c.tc('clone')[0]; if (!me || !cl || me.zone === cl.zone) return; const a = me.zone, b = cl.zone;
        c.E.moveUnit(c.state, me, b); c.E.moveUnit(c.state, cl, a); c.log('swaps locations with a Shadow Clone.'); } }] });
  // Kennen, Storm of Shuriken: Beim Spielen Burn 2. Wenn ich erobere, gib einem Zauber in deinem Trash bis Zugende [Flow] in Hoehe seiner Kosten.
  define('ven-113', { textDe: 'Wenn du mich spielst, Burn 2. Wenn ich erobere, gib einem Zauber in deinem Trash in diesem Zug Flow in Höhe seiner Kosten.',
    triggers: [{ on: 'play', text: 'I am played: Burn 2.', resolve(c) { c.E.burn(c.state, c.controller, 2); } },
      { on: 'conquer', who: 'self', text: 'I conquer: a spell in your trash gets Flow.', condition: c => c.me.trash.some(x => defs[x.defId].type === 'spell'),
        steps: [c => c.askCards({ key: 's', prompt: 'Kennen: choose a spell in your trash (Flow equal to its cost, this turn).', min: 1, max: 1, candidates: ids(c.me.trash.filter(x => defs[x.defId].type === 'spell')), cards: c.me.trash.filter(x => defs[x.defId].type === 'spell').map(x => ({ id: x.id, defId: x.defId })) }),
          c => { const x = c.E.getCard(c.state, (c.mem.s || [])[0]); if (x && x.zone === 'trash') { c.E.addPlMod(c.state, c.controller, { type: 'grantFlow', cardId: x.id }); c.log('gives ' + c.E.cardName(x) + ' Flow this turn.'); } }] }] });

})(typeof globalThis !== 'undefined' ? globalThis : this);
