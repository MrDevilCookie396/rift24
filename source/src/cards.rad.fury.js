(function (root) { const RB = root.RB = root.RB || {};
  // Radiance (RAD), Gruppe fury. Jede Karte mit RB.Cards.define('rad-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md ("Radiance") und docs/AGENT_BRIEF_CARDS.md.
  // [Deploy], [Disarm N] und [Show Off] liest cards.js aus dem Kartentext (Beweis-Karten: cards.rad.core.js). Typ-Korrekturen der Rohdaten: docs/RULES_RAD.md, per define(code, { type: ... }).
  // Offene Karten: node tools/todo-cards.js RAD <Gruppe>   (Engine-Wuensche: test/requests/rad.fury.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;
  const nm = (c, u) => c.E.cardName(u);
  const mineUnits = c => c.E.unitsOnBoard(c.state).filter(u => u.controller === c.controller);
  const openBfs = state => state.battlefields.filter(b => !b.controller && !b.units.length).map(b => b.id);

  // rad-007 Rally for War: Rohdaten sagen "gear", der Text ist ein einmaliger Effekt: Zauber.
  define('rad-007', { type: 'spell', textDe: 'Wähle ein von Gegnern besetztes Battlefield. Spiele dort drei 1-Macht-Recruit-Token.',
    targets: [H.pickBf({ prompt: 'Rally for War: choose a battlefield occupied by enemies (three Recruits).', verb: 'Three Recruits at', cands: c => c.state.battlefields.filter(b => b.units.some(u => RB.foe(u.controller, c.controller))).map(b => b.id) })],
    steps: [
      c => { const bf = c.bfPick('bf'); if (!bf) return; for (let i = 0; i < 3; i++) c.E.createToken(c.state, c.controller, 'recruit', bf, { played: true }); c.log('plays three Recruit tokens to ' + c.E.bfName(c.state, bf) + '.'); }] });

  // rad-008 War Scout: Accelerate (Rohtext). Wenn du mich spielst, gib einer Einheit +2 Macht in diesem Zug.
  define('rad-008', { textDe: 'Accelerate. Wenn du mich spielst, gib einer Einheit +2 Macht in diesem Zug.',
    triggers: [{ on: 'play', text: 'Played: a unit gets +2 Might.', targets: [H.unitAny(1, 'War Scout: choose a unit (+2 Might this turn).')],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: 2, until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' +2 Might (this turn).'); } } }] });

  // rad-010 Forbidden Technique: Mache eine Einheit bereit. Spielst du eine Karte mit Energiekosten 7+, darfst du dies fuer [1][C][C] aus dem Trash spielen und verbannen.
  const FT_COST = { energy: 1, power: 2, domains: ['Fury'] }, FT_OPT = { ignoreEnergy: true, ignorePower: true };
  define('rad-010', { textDe: 'Mache eine Einheit bereit. Wenn du eine Karte mit Energiekosten 7 oder mehr spielst, darfst du dies für [1][C][C] aus dem Trash spielen. Verbanne dies dann.',
    targets: [H.unitAny(1, 'Forbidden Technique: choose a unit (Ready it).')],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.readyCard(c.state, u, c.controller); c.log('readies ' + nm(c, u) + ' ready.'); } if (c.playedFrom === 'trash') c.task.toZone = 'banished'; },
    triggers: [{ on: 'played', who: 'you', zone: 'trash', text: 'Card with Energy cost 7+ played: play Forbidden Technique from your trash?',
      condition: c => !!c.card && c.card.zone === 'trash' && c.ev.energyCost >= 7 && c.ev.cardId !== c.cardId && c.canPay(FT_COST),
      steps: [c => { if (c.card && c.card.zone === 'trash' && c.canPay(FT_COST)) c.askMay({ key: 'p', prompt: 'Forbidden Technique: pay [1][C][C] and play it from your trash (it gets banished)?' }); },
        c => { const k = c.card; if (!c.yes('p') || !k || k.zone !== 'trash' || !c.canPlay(k, FT_OPT) || !c.pay(FT_COST)) return; c.playFree(k, FT_OPT); }] }] });

  // rad-014 Shimmering Swimmer: Als Zusatzkosten darfst du eine eigene Einheit oder ein eigenes Gear toeten. Wenn du mich spielst und bezahlt hast: 2 Schaden an eine Einheit.
  define('rad-014', { textDe: 'Du darfst als Zusatzkosten eine eigene Einheit oder ein eigenes Gear töten. Wenn du mich spielst und die Zusatzkosten bezahlt hast, füge einer Einheit 2 Schaden zu.',
    targets: [{ key: 'sac', cost: true, costAction: 'kill', min: 0, max: 1, prompt: 'Shimmering Swimmer: optionally kill a friendly unit or gear (additional cost).',
      cand: c => ids(c.E.unitsOnBoard(c.state).concat(c.E.gearOnBoard(c.state)).filter(x => RB.ally(x.controller, c.controller))) }],
    triggers: [{ on: 'play', text: 'Played with additional cost: 2 damage to a unit.', condition: c => c.paidCost('sac').length > 0,
      targets: [H.unitAny(1, 'Shimmering Swimmer: choose a unit (2 damage).')],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.damage(u, 2); } }] });

  // rad-015 Akali, Brash: Das erste Mal, dass ich mich pro Zug bewege: [Add] [1][A]. Das zweite Mal: oberste Karte verbannen, bis zur naechsten Ending Phase spielbar.
  define('rad-015', { textDe: 'Beim ersten Bewegen je Zug: erhalte [1][A]. Beim zweiten Bewegen je Zug: verbanne die oberste Karte deines Decks; du darfst sie bis zu deiner nächsten Ending Phase spielen.',
    triggers: [{ on: 'move', who: 'self', text: 'First move: gain [1][A].', condition: c => c.ev.moves === 1, resolve(c) { c.E.addMana(c.state, c.controller, { energy: 1, any: 1 }); c.log('gains [1][A].'); } },
      { on: 'move', who: 'self', text: 'Second move: banish the top card (playable).', condition: c => c.ev.moves === 2, resolve(c) { c.E.banishTopPlayable(c.state, c.controller); } }] });

  // rad-018 Drakehound Packmaster: Decke die oberste Karte des gegnerischen Decks auf; verbanne sie und spiele sie ohne Kosten (der Rest wird recycelt).
  define('rad-018', { textDe: 'Wenn du mich spielst, decke die oberste Karte des gegnerischen Hauptdecks auf, verbanne sie und spiele sie ohne Kosten. Den Rest recycle.',
    triggers: [{ on: 'play', text: 'Played: banish the top card of the opponent\'s deck and play it for free.',
      steps: [c => c.E.revealFoeTops(c),
        c => { const k = c.E.foeTopPick(c); if (!k || k.zone !== 'deck') return; c.E.banish(c.state, k); c.log('banishes ' + nm(c, k) + ' from the enemy deck.'); if (c.canPlay(k, { ignoreEnergy: true, ignorePower: true })) c.playFree(k, { ignoreEnergy: true, ignorePower: true }); }] }] });

  // rad-021 Ekko, Revolutionary: Ich komme bereit ins Spiel. Assault. [Action][>] Wirf 1 ab, [1][C]: Verbanne mich, dann spiele mich ohne Kosten in deine Basis.
  define('rad-021', { textDe: 'Ich komme bereit ins Spiel. Assault. Aktion, wirf 1 Karte ab, zahle [1][C]: Verbanne mich, dann spiele mich ohne Kosten in deine Basis.', enterReady: true,
    activated: [{ text: 'Banish me, then play me to your base.', cost: { energy: 1, power: 1, domains: ['Fury'] },
      targets: [{ key: 'dis', cost: true, costAction: 'discard', min: 1, max: 1, prompt: 'Ekko: discard 1 card (cost).', cand: c => ids(c.me.hand) }],
      resolve(c) { const k = c.src; if (!k || k.zone === 'banished' || !c.E.permanents(c.state).includes(k)) return; c.E.banish(c.state, k); c.log('banishes ' + nm(c, k) + ' and plays it to base.'); c.playFree(k, { to: 'base', ignoreEnergy: true, ignorePower: true }); } }] });

  // rad-067 Clocktower Guardian: Wenn du mich spielst oder ich halte: Predict 3. Deathknell: verbanne die oberste Karte; du darfst sie ohne Energiekosten spielen.
  define('rad-067', { textDe: 'Wenn du mich spielst oder ich halte: Predict 3. Deathknell: Verbanne die oberste Karte deines Hauptdecks; du darfst sie ohne Energiekosten spielen.',
    triggers: [{ on: 'play', text: 'Played: Predict 3.', steps: H.predictSteps(3, 'p') }, { on: 'hold', who: 'self', text: 'I hold: Predict 3.', steps: H.predictSteps(3, 'p') },
      { on: 'death', who: 'self', deathknell: true, text: 'Deathknell: banish the top card, playable ignoring its Energy cost.',
        steps: [c => { const k = c.me.deck[0]; if (!k) return; c.E.banish(c.state, k); c.mem.k = k.id; c.log('banishes ' + nm(c, k) + '.'); c.askMay({ key: 'p', prompt: 'Clocktower Guardian: ' + nm(c, k) + ' without paying Energy?' }); },
          c => { const k = c.E.getCard(c.state, c.mem.k); if (!c.yes('p') || !k || k.zone !== 'banished') return; if (c.canPlay(k, { ignoreEnergy: true })) c.playFree(k, { ignoreEnergy: true }); else c.log('cannot ' + nm(c, k) + ' play.'); }] }] });

  // rad-081 Elnuk Herd: Hidden (Rohtext). Wenn du mich spielst, gib einer anderen eigenen Einheit +3 Macht; recycle mich, wenn ich verdeckt gespielt wurde.
  define('rad-081', { textDe: 'Hidden. Wenn du mich spielst, gib einer anderen eigenen Einheit +3 Macht in diesem Zug, dann recycle mich, wenn ich verdeckt gespielt wurde.',
    triggers: [{ on: 'play', text: 'Played: another friendly unit gets +3 Might; you may recycle me.',
      steps: [c => c.askCards({ key: 'u', prompt: 'Elnuk Herd: choose another friendly unit (+3 Might this turn).', candidates: ids(friendly(c).filter(u => u.id !== c.cardId)), min: 1, max: 1 }),
        c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (u) { c.E.addMod(u, { might: 3, until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' +3 Might (this turn).'); }
          if (c.ev.fromHidden && c.card) { c.E.recycleCard(c.state, c.card); c.log('recycles ' + nm(c, c.card) + '.'); } }] }] });

  // rad-093 Disposal Expert: Ich komme bereit ins Spiel, wenn du keine andere Einheit kontrollierst. Disarm 2 (Rohtext).
  define('rad-093', { textDe: 'Ich komme bereit ins Spiel, wenn du keine andere Einheit kontrollierst. Disarm 2.',
    entersReady: (state, p, card) => !EE().unitsOnBoard(state).some(u => u.controller === p && u.id !== card.id) });

  // rad-102 Demon Shade: Hidden. Wahl einer eigenen Einheit, dann eines: auf ein offenes Battlefield bewegen / Ganking, wenn es kein offenes gibt.
  define('rad-102', { textDe: 'Hidden. Wähle eine eigene Einheit, dann eines: Bewege sie zu einem offenen Battlefield; oder sie erhält in diesem Zug Ganking, wenn es keine offenen Battlefields gibt.',
    targets: [{ key: 'unit', prompt: 'Demon Shade: choose a friendly unit.', min: 1, max: 1, cand: c => ids(friendly(c)) }],
    modes: [{ text: 'Move it to an open battlefield', condition: c => openBfs(c.state).length > 0,
        targets: [H.pickBf({ prompt: 'Demon Shade: choose an open battlefield.', verb: 'Move to', cands: c => openBfs(c.state) })],
        steps: [
          c => { const u = c.tc('unit')[0], bf = c.bfPick('bf'); if (u && bf && openBfs(c.state).includes(bf) && c.E.moveUnit(c.state, u, bf)) c.log('moves ' + nm(c, u) + ' to ' + c.E.bfName(c.state, bf) + '.'); }] },
      { text: 'Ganking this turn (only without open battlefields)', condition: c => openBfs(c.state).length === 0,
        resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { keywords: ['Ganking'], until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' Ganking (this turn).'); } } }] });

  // rad-108 Bushwhack Trap: Rohdaten "unit", ist Deploy-Gear. Kontrollierst du (oder ein Verbuendeter) dieses Battlefield, darf dieser Spieler hier eine zusaetzliche Karte verdeckt legen.
  define('rad-108', { type: 'gear', textDe: 'Deploy. Solange du dieses Battlefield kontrollierst, darfst du hier eine zusätzliche Karte verdeckt legen.',
    extraHide: (state, src, b) => (src.zone === b.id ? 1 : 0) });

  // rad-111 Mechanical Bandit: Zu Beginn deiner Beginning Phase decken beide Spieler die oberste Karte auf. Hast du eine Karte mit den niedrigsten Energiekosten aufgedeckt, ziehe sie. Recycle den Rest.
  define('rad-111', { textDe: 'Zu Beginn deiner Beginning Phase deckt jeder Spieler die oberste Karte seines Hauptdecks auf. Hast du eine Karte mit den niedrigsten Energiekosten aufgedeckt, ziehe sie. Recycle den Rest.',
    triggers: [{ on: 'beginning', text: 'Beginning Phase: both reveal; the lowest cost draws.',
      resolve(c) { const en = k => defs[k.defId].energy || 0, n = c.state.players.length, tops = [];
        for (let i = 0; i < n; i++) { const k = c.E.revealTop(c.state, (c.controller + i) % n, 1)[0]; tops.push(k || null); }
        const a = tops[0]; if (!tops.some(Boolean)) return;
        const mine = a && tops.every(b => !b || en(a) <= en(b));
        if (mine) { c.draw(1); c.log('draws ' + nm(c, a) + ' (lowest Energy cost).'); } else if (a) c.log('does not have the lowest cost.');
        for (const k of tops) if (k && k !== (mine ? a : null) && k.zone === 'deck') c.E.recycleCard(c.state, k); }
    }] });

})(typeof globalThis !== 'undefined' ? globalThis : this);
