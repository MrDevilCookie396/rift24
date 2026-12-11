(function (root) { const RB = root.RB = root.RB || {};
  // Signature-Karten (Spiritforged, Mehrfarbiges und Legenden). Jede Karte mit RB.Cards.define('sfd-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md.
  // Offene Karten: node tools/todo-cards.js SFD Multi | Legend  (Engine-Wuensche: test/requests/sfd.sig.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;

  const isTag = (u, tag) => RB.Engine._.E.cardTags(null, u).indexOf(tag) >= 0;
  const myUnitsTagged = (c, tag) => friendly(c).filter(u => isTag(u, tag));
  // Spielorte fuer eine gespielte Einheit: Basis + Battlefields, die der Spieler kontrolliert
  const destsOf = (c, p) => ['base'].concat(c.state.battlefields.filter(b => b.controller === p).map(b => b.id));
  const askDest = (c, p, key, prompt, player) => {
    const d = destsOf(c, p); if (d.length > 1) c.askOption({ key, prompt, options: d.map(x => x === 'base' ? 'Base' : c.E.bfName(c.state, x)), player });
  };
  // "Reveal the top 2 cards of your Main Deck. You may play one of them [(reducing its cost)]. [Draw|Recycle] the rest."
  // Liefert Schritte (Schluessel: ids, pick, dest); rest: 'draw' | 'recycle'; reduce: Energie-Ermaessigung; gate: Schritte laufen nur, wenn c.mem.go gesetzt ist (Vorspann setzt es)
  const revealPlaySteps = (name, reduce, rest) => [
    c => {
      const top = c.E.revealTop(c.state, c.controller, 2); c.mem.ids = top.map(x => x.id);
      const ok = top.filter(k => c.canPlay(k, { reduceEnergy: reduce }));
      // Alle aufgedeckten Karten werden gezeigt (cards), waehlbar sind nur die spielbaren (candidates); ohne spielbare Karte gibt es keine Frage (Reveal-Ereignis/Log zeigen die Karten trotzdem beiden Spielern)
      if (ok.length) c.askCards({ key: 'pick', prompt: name + ': Choose one of the revealed cards to play' + (reduce ? ' (costs [' + reduce + '] less)' : '') + ' - or none.', candidates: ok.map(x => x.id), min: 0, max: 1, cards: top.map(x => ({ id: x.id, defId: x.defId })) });
      else if (top.length) c.log('cannot play any of the revealed cards.');
    },
    c => { const k = c.E.getCard(c.state, (c.mem.pick || [])[0]); if (k && k.zone === 'deck' && defs[k.defId].type === 'unit') askDest(c, c.controller, 'dest', name + ': Where to play?'); },
    c => {
      const k = c.E.getCard(c.state, (c.mem.pick || [])[0]);
      if (k && k.zone === 'deck') { const o = { reduceEnergy: reduce }; if (defs[k.defId].type === 'unit') o.to = destsOf(c, c.controller)[c.mem.dest || 0] || 'base'; c.playFree(k, o); }
    },
    c => {
      // Die nicht gespielten Karten: genau diese ziehen bzw. recyceln (nicht blind "the top n": die gespielte Karte hat evtl. selbst Karten gezogen/bewegt)
      const left = (c.mem.ids || []).map(id => c.E.getCard(c.state, id)).filter(k => k && k.zone === 'deck');
      if (rest === 'draw') { if (left.length) { c.E.putOnTop(c.state, c.controller, left.map(k => k.id)); c.draw(left.length); c.log('draws ' + left.length + ' card(s).'); } }
      else for (const k of left) c.E.recycleCard(c.state, k);
    }
  ];
  const gate = f => c => { if (c.mem.go) return f(c); };

  // ================= Multi (Signature) =================
  // Danger Zone: Reaction, Repeat [1][A]. Deine Mechs erhalten +1 Macht in diesem Zug.
  define('sfd-182', { textDe: 'Reaction. Repeat [1][A]. Deine Mechs erhalten +1 Macht in diesem Zug.',
    resolve(c) { for (const u of myUnitsTagged(c, 'Mech')) c.E.addMod(u, { might: 1, until: 'endOfTurn' }); } });
  // Reine Datenkarten (Quick-Draw/Equip/Temporary/Unique kommen aus den Rohdaten)
  define('sfd-186', { textDe: 'Quick-Draw. Equip [A]. Temporary. +3 Macht für die Einheit.' });             // Spinning Axe
  define('sfd-190', { ...RB.EquipFx['sfd-190'], textDe: 'Unique. Equip [A]. +3 Macht für die Einheit.' });                            // Forgefire Cape
  define('sfd-191', { ...RB.EquipFx['sfd-191'], textDe: 'Unique. Equip [A]. +3 Macht für die Einheit.' });                            // Rabadon's Deathcrown
  // Shurelya's Requiem: Wenn du dies spielst, mache deine Einheiten bereit.
  define('sfd-192', { textDe: 'Unique. Equip [A]. +2 Macht. Wenn du dies spielst, mache deine Einheiten bereit. Deine Einheiten hier haben Ganking.', givesHere: ['Ganking'],
    triggers: [{ on: 'play', text: 'I am played: ready your units.',
      resolve(c) { let n = 0; for (const u of friendly(c)) if (u.exhausted) { c.E.readyCard(c.state, u, c.controller); n++; } c.log('readies ' + n + ' unit(s) ready.'); } }] });
  // Void Rush: Deckt die obersten 2 Karten deines Main Decks auf. Du darfst eine spielen ([2] billiger). Ziehe die nicht gespielten.
  define('sfd-188', { textDe: 'Decke die obersten 2 Karten deines Decks auf. Du darfst eine davon spielen (kostet [2] weniger). Ziehe die übrigen.',
    steps: revealPlaySteps('Void Rush', 2, 'draw') });
  // Defiant Dance: Reaction. Eine Einheit erhaelt +2 Macht, eine andere Einheit -2 Macht (diesen Zug).
  define('sfd-196', { textDe: 'Reaction. Eine Einheit erhält +2 Macht und eine andere Einheit -2 Macht in diesem Zug.',
    targets: [{ key: 'up', prompt: 'Choose a unit (+2 Might).', min: 1, max: 1, cand: c => ids(c.E.unitsOnBoard(c.state)) },
      { key: 'down', prompt: 'Choose another unit (-2 Might).', min: 1, max: 1, cand: c => ids(c.E.unitsOnBoard(c.state)).filter(id => id !== (c.choices.up || [])[0]) }],
    resolve(c) { const a = c.tc('up')[0], b = c.tc('down')[0]; if (a) c.E.addMod(a, { might: 2, until: 'endOfTurn' }); if (b && b !== a) c.E.addMod(b, { might: -2, until: 'endOfTurn' }); } });
  // Arise!: Spiele fuer jedes eigene Equipment einen 2-Macht-Sand-Soldier-Token. Mache dann zwei davon bereit.
  define('sfd-198', { textDe: 'Spiele für jedes deiner Equipment einen Sand-Soldier-Token (2 Macht). Mache dann zwei davon bereit.',
    steps: [c => {
      const n = H.myEquipment(c).length; c.mem.tok = [];
      for (let i = 0; i < n; i++) { const t = c.E.createToken(c.state, c.controller, 'sand_soldier', 'base', { played: true }); if (t) c.mem.tok.push(t.id); }
      if (n) c.log('plays ' + c.mem.tok.length + ' Sand-Soldier-Token.');
      if (c.mem.tok.length) c.askCards({ key: 'rdy', prompt: 'Arise!: choose up to two Sand Soldiers to ready.', candidates: c.mem.tok.slice(), min: Math.min(2, c.mem.tok.length), max: 2 });
    }, c => { for (const id of c.mem.rdy || []) { const u = c.E.getCard(c.state, id); if (u && u.exhausted) c.E.readyCard(c.state, u, c.controller); } }] });
  // Arcane Shift: Action. Verbanne eine eigene Einheit, dann spielt ihr Besitzer sie ohne Kosten. 3 Schaden an eine gegnerische Einheit auf einem Battlefield. Verbanne dies.
  define('sfd-200', { textDe: 'Action. Verbanne eine eigene Einheit; ihr Besitzer spielt sie dann ohne Kosten. 3 Schaden an eine gegnerische Einheit auf einem Battlefield. Verbanne diesen Zauber.',
    targets: [{ key: 'own', prompt: 'Arcane Shift: choose a friendly unit (banish, then play).', min: 1, max: 1, cand: c => ids(friendly(c)) },
      { key: 'foe', prompt: 'Arcane Shift: choose an enemy unit at a battlefield (3 damage).', min: 1, max: 1, cand: c => ids(atBf(enemy(c))) }],
    steps: [c => {
      c.task.toZone = 'banished';
      const u = c.tc('own')[0]; if (!u) return;
      c.mem.owner = u.owner; c.mem.uid = u.id; c.mem.tok = u.token ? 1 : 0;
      c.E.banish(c.state, u); c.log('banishes ' + c.E.cardName(u) + '.');
      if (!u.token) askDest(c, u.owner, 'dest', 'Arcane Shift: where do you play it?', u.owner === c.controller ? undefined : u.owner);
    }, c => {
      const u = c.E.getCard(c.state, c.mem.uid);
      if (u && !c.mem.tok && u.zone === 'banished') { const p = c.mem.owner; c.playFree(u, { ignoreEnergy: true, ignorePower: true, to: destsOf(c, p)[c.mem.dest || 0] || 'base', player: p }); }
    }, c => { const t = c.tc('foe')[0]; if (t) c.damage(t, 3); }] });
  // On the Hunt: Mache deine Einheiten bereit.
  define('sfd-204', { textDe: 'Mache deine Einheiten bereit.',
    resolve(c) { let n = 0; for (const u of friendly(c)) if (u.exhausted) { c.E.readyCard(c.state, u, c.controller); n++; } c.log('readies ' + n + ' unit(s) ready.'); } });
  // Riposte: Reaction. Waehle eine eigene Einheit und einen Zauber. Kontere ihn; die Einheit erhaelt +Macht in Hoehe seiner Energiekosten (diesen Zug).
  define('sfd-206', { textDe: 'Reaction. Wähle eine eigene Einheit und einen Zauber. Kontere ihn; die Einheit erhält in diesem Zug Macht in Höhe seiner Energiekosten.',
    targets: [{ key: 'unit', prompt: 'Riposte: choose a friendly unit (+Might).', min: 1, max: 1, cand: c => ids(friendly(c)) },
      { key: 'spell', prompt: 'Riposte: choose a spell on the chain (it is countered).', min: 1, max: 1, cand: c => c.E.spellItems(c.state).filter(it => it.cardId !== c.cardId).map(it => it.cardId) }],
    resolve(c) {
      const u = c.tc('unit')[0], sid = (c.choices.spell || [])[0], it = c.E.spellItems(c.state).find(x => x.cardId === sid);
      if (!it) return;
      const cost = defs[it.defId].energy || 0;
      if (c.E.counterSpell(c.state, sid)) { c.log('counters ' + defs[it.defId].name + '.'); if (u && cost) c.E.addMod(u, { might: cost, until: 'endOfTurn' }); }
    } });

  // ================= Legenden =================
  // Rumble: Deine Mechs haben Shield.
  define('sfd-181', { textDe: 'Deine Mechs haben Shield (+1 Macht, solange sie verteidigen).',
    grants: (state, src, t) => (t.controller === src.controller && isTag(t, 'Mech') ? ['Shield'] : []) });
  // Draven: Wenn du einen Kampf gewinnst, ziehe 1.
  define('sfd-185', { textDe: 'Wenn du einen Kampf gewinnst, ziehe 1.',
    triggers: [{ on: 'combatWon', who: 'you', text: 'You win a combat: Draw 1.', resolve(c) { c.draw(1); } }] });
  // Rek'Sai: Wenn du eroberst, darfst du mich erschoepfen: decke die obersten 2 Karten auf, spiele eine (zahlt Kosten), recycle den Rest.
  // Das Erschoepfen ist Kosten; mem.go merkt es sich, damit eine Wiederholung des Schritts (Void Hatchling: Rueckfrage vor dem Aufdecken) nicht erneut erschoepft/ueberspringt.
  define('sfd-187', { textDe: 'Wenn du eroberst, darfst du mich erschöpfen: decke die obersten 2 Karten deines Decks auf, spiele eine davon und recycle den Rest.',
    triggers: [{ on: 'conquer', who: 'you', text: 'Conquer: exhaust Rek\'Sai and reveal 2 cards?', condition: c => !!c.card && !c.card.exhausted,
      steps: [c => { if (c.card && !c.card.exhausted) c.askMay({ key: 'go0', prompt: 'Exhaust Rek\'Sai and reveal the top 2 cards of your deck?' }); },
        c => { if (!c.mem.go && c.yes('go0') && c.card && !c.card.exhausted) { c.E.exhaustCard(c.state, c.card); c.mem.go = 1; } if (c.mem.go) revealPlaySteps('Rek\'Sai', 0, 'recycle')[0](c); },
        gate(revealPlaySteps('Rek\'Sai', 0, 'recycle')[1]), gate(revealPlaySteps('Rek\'Sai', 0, 'recycle')[2]), gate(revealPlaySteps('Rek\'Sai', 0, 'recycle')[3])] }] });
  // Jax: [1], T: loesgeloestes Equipment anlegen. T: angelegtes Equipment umlegen.
  define('sfd-193', { textDe: '[1], Erschöpfen: Lege ein losgelöstes Equipment an eine eigene Einheit an. Erschöpfen: Lege ein angelegtes Equipment an eine eigene Einheit an.',
    activated: [{ text: '[1], Exhaust: attach a detached Equipment.', cost: { exhaust: true, energy: 1 },
      targets: [{ key: 'gear', prompt: 'Choose a friendly, detached Equipment.', min: 1, max: 1, cand: c => ids(H.myEquipment(c).filter(g => !g.attachedTo)) }, friendlyUnit],
      resolve(c) { const g = c.tc('gear')[0], u = c.tc('unit')[0]; if (g && u && !g.attachedTo) c.E.attach(c.state, g, u, c.controller); } },
    { text: 'Exhaust: attach an attached Equipment to another friendly unit.', cost: { exhaust: true },
      targets: [{ key: 'gear', prompt: 'Choose a friendly, attached Equipment.', min: 1, max: 1, cand: c => ids(H.myEquipment(c).filter(g => !!g.attachedTo)) }, friendlyUnit],
      resolve(c) { const g = c.tc('gear')[0], u = c.tc('unit')[0]; if (g && u && g.attachedTo) c.E.attach(c.state, g, u, c.controller); } }] });
  // Irelia: Wenn du eine eigene Einheit waehlst, darfst du mich erschoepfen und [A] zahlen, um sie bereit zu machen. Wenn du eroberst, darfst du [1] zahlen, um mich bereit zu machen.
  define('sfd-195', { textDe: 'Wenn du eine eigene Einheit wählst, darfst du mich erschöpfen und [A] bezahlen, um sie bereit zu machen. Wenn du eroberst, darfst du [1] bezahlen, um mich bereit zu machen.',
    triggers: [{ on: 'chosen', who: 'you', text: 'Friendly unit chosen: exhaust Irelia and pay [A] to ready it?',
      condition: c => { const u = c.E.getCard(c.state, c.ev.cardId); return c.ev.targetCtrl === c.controller && c.ev.ctype === 'unit' && !!u && u.exhausted && !!c.card && !c.card.exhausted && c.canPay({ any: 1 }); },
      steps: [c => { const u = c.E.getCard(c.state, c.ev.cardId); if (u && u.exhausted && c.card && !c.card.exhausted && c.canPay({ any: 1 })) c.askMay({ key: 'rd', prompt: 'Irelia: exhaust and pay [A] to ready ' + c.E.cardName(u) + ' ready?' }); },
        c => { const u = c.E.getCard(c.state, c.ev.cardId); if (c.yes('rd') && u && c.card && !c.card.exhausted && c.pay({ any: 1 })) { c.card.exhausted = true; c.E.readyCard(c.state, u, c.controller); c.log('readies ' + c.E.cardName(u) + ' ready.'); } }] },
    { on: 'conquer', who: 'you', text: 'Conquer: pay [1] to ready Irelia?', condition: c => !!c.card && c.card.exhausted && c.canPay({ energy: 1 }),
      steps: [c => { if (c.card && c.card.exhausted && c.canPay({ energy: 1 })) c.askMay({ key: 'rd', prompt: 'Irelia is exhausted. Pay [1] to READY her again (so you can use her ability again this turn)?' }); },
        c => { if (c.yes('rd') && c.card && c.card.exhausted && c.pay({ energy: 1 })) { c.card.exhausted = false; c.log('readies Irelia.'); } }] }] });
  // Azir: Deine Sand Soldiers haben Weaponmaster. [1], T: Spiele einen Sand-Soldier-Token in deine Basis (nur, wenn du diesen Zug ein Equipment gespielt hast).
  define('sfd-197', { textDe: 'Deine Sand Soldiers haben Weaponmaster. [1], Erschöpfen: Spiele einen Sand-Soldier-Token in deine Basis (nur, wenn du diesen Zug ein Equipment gespielt hast).',
    grants: (state, src, t) => (t.controller === src.controller && isTag(t, 'Sand Soldier') ? ['Weaponmaster'] : []),
    activated: [{ text: '[1], Exhaust: play a Sand Soldier token (Equipment played this turn).', cost: { exhaust: true, energy: 1 }, condition: c => ((c.me.playedBy || {}).equipment || 0) > 0,
      resolve(c) { c.E.createToken(c.state, c.controller, 'sand_soldier', 'base', { played: true }); c.log('plays a Sand Soldier token.'); } }] });
  // Fiora, Grand Duelist: Wenn eine deiner Einheiten Mighty wird, darfst du mich erschoepfen, um 1 Rune erschoepft zu channeln.
  define('sfd-205', { textDe: 'Wenn eine deiner Einheiten Mighty wird, darfst du mich erschöpfen, um 1 Rune erschöpft zu channeln.',
    triggers: [{ on: 'mighty', who: 'you', text: 'Unit becomes Mighty: exhaust Fiora to channel 1 Rune exhausted?', condition: c => !!c.card && !c.card.exhausted,
      steps: [c => { if (c.card && !c.card.exhausted) c.askMay({ key: 'ch', prompt: 'Exhaust Fiora to channel 1 Rune exhausted?' }); },
        c => { if (c.yes('ch') && c.card && !c.card.exhausted) { c.card.exhausted = true; c.E.channel(c.state, c.controller, 1, true); c.log('channels 1 Rune (exhausted).'); } }] }] });

  // Ornn, Fire Below the Mountain: Erschoepfen, Reaction: Fuege [A] hinzu. Nur zum Spielen von Gear oder fuer Gear-Faehigkeiten (zweckgebundenes Mana).
  define('sfd-189', { textDe: 'Erschöpfen, Reaction: Füge [A] hinzu. Nur zum Spielen von Gear oder für Gear-Fähigkeiten.',
    activated: [{ text: 'Exhaust, Reaction: add [A] (gear only).', cost: { exhaust: true }, timing: 'reaction', mana: { power: 1, gearOnly: true } }] });

  // Ezreal, Prodigal Explorer: Erschoepfen, Reaction: Ziehe 1. Nur, wenn du in diesem Zug zweimal gegnerische Einheiten und/oder Gear mit Zaubern oder Einheiten-Faehigkeiten gewaehlt hast.
  define('sfd-199', { textDe: 'Erschöpfen, Reaction: Ziehe 1. Nur, wenn du in diesem Zug zweimal gegnerische Einheiten und/oder Gear mit Zaubern oder Einheiten-Fähigkeiten gewählt hast.',
    activated: [{ text: 'Exhaust, Reaction: Draw 1 (after two enemy choices).', cost: { exhaust: true }, timing: 'reaction',
      condition: c => c.E.chosenThisTurn(c.state, c.controller, { enemy: true, by: ['spell', 'unit ability'] }) >= 2,
      resolve(c) { c.draw(1); } }] });

  // Renata Glasc, Chem-Baroness: Wenn du haeltst, darfst du mich erschoepfen: spiele ein Gold (erschoepft). Ist dein Punktestand innerhalb von 3 Punkten des Siegwerts, bringt dein Gold zusaetzlich [1].
  define('sfd-201', { textDe: 'Wenn du hältst, darfst du mich erschöpfen, um ein Gold (erschöpft) zu spielen. Solange dein Punktestand höchstens 3 Punkte unter dem Siegwert liegt, bringt dein Gold zusätzlich [1].',
    triggers: [{ on: 'hold', who: 'you', text: 'You hold: exhaust Renata for a Gold?', condition: c => !!c.card && !c.card.exhausted,
      steps: [c => { if (c.card && !c.card.exhausted) c.askMay({ key: 'g', prompt: 'Exhaust Renata and play a Gold (exhausted)?' }); },
        c => { if (c.yes('g') && c.card && !c.card.exhausted) { c.card.exhausted = true; c.E.playGold(c.state, c.controller, 1); c.log('plays a Gold (exhausted).'); } }] }],
    manaBonus: (state, src, host, mana) => (host.defId === 'gold' && host.controller === src.controller && RB.Engine._.E.winScore(state) - state.players[src.controller].points <= 3 ? { energy: 1 } : null) });

  // Sivir, Battle Mistress: Wenn du eine Rune recycelst, darfst du mich erschoepfen: spiele ein Gold (erschoepft). Wenn eine oder mehrere gegnerische Einheiten sterben, mache mich bereit.
  define('sfd-203', { textDe: 'Wenn du eine Rune recycelst, darfst du mich erschöpfen, um ein Gold (erschöpft) zu spielen. Wenn eine oder mehrere gegnerische Einheiten sterben, mache mich bereit.',
    triggers: [{ on: 'runeRecycled', who: 'you', text: 'You recycle a Rune: exhaust Sivir for a Gold?', condition: c => !!c.card && !c.card.exhausted,
      steps: [c => { if (c.card && !c.card.exhausted) c.askMay({ key: 'g', prompt: 'Exhaust Sivir and play a Gold (exhausted)?' }); },
        c => { if (c.yes('g') && c.card && !c.card.exhausted) { c.card.exhausted = true; c.E.playGold(c.state, c.controller, 1); c.log('plays a Gold (exhausted).'); } }] },
    { on: 'death', who: 'opp', text: 'Enemy unit dies: Sivir becomes ready.', condition: c => c.ev.ctype === 'unit' && !!c.card && c.card.exhausted,
      resolve(c) { if (c.card && c.card.exhausted) { c.E.readyCard(c.state, c.card, c.controller); c.log('readies Sivir.'); } } }] });

  // Relentless Pursuit: Action. Bewege eine eigene Einheit. Du darfst ein Equipment desselben Kontrolleurs an sie anlegen. Diesen Zug hat sie "When I conquer, you may move me to my base."
  define('sfd-184', { id: 'relentless_pursuit', textDe: 'Action. Bewege eine eigene Einheit. Du darfst ein eigenes Equipment an sie anlegen. In diesem Zug hat sie: „Wenn ich erobere, darfst du mich in meine Basis bewegen.“',
    targets: [friendlyUnit, H.pickDest('unit', (c, u) => ['base', 'bf0', 'bf1'].filter(z => z !== u.zone), { prompt: 'Relentless Pursuit: Where is the unit moved?' })],
    modTriggers: [{ on: 'conquer', who: 'self', text: 'I conquer: move to base?', condition: c => !!c.card && c.card.zone !== 'base',
      steps: [c => c.askMay({ key: 'b', prompt: 'Relentless Pursuit: ' + (c.card ? c.E.cardName(c.card) : 'Unit') + ' move to base?' }),
        c => { if (c.yes('b') && c.card && c.card.zone !== 'base' && c.E.moveUnit(c.state, c.card, 'base')) c.log('moves ' + c.E.cardName(c.card) + ' to base.'); }] }],
    steps: [
      c => { const u = c.tc('unit')[0]; if (!u) return; const to = (c.choices._dest || [])[0];
        if (to && to !== u.zone && c.E.moveUnit(c.state, u, to, {})) c.log('moves ' + c.E.cardName(u) + ' to ' + (to === 'base' ? 'Base' : c.E.bfName(c.state, to)) + '.');
        if (u.zone === 'hand' || !c.E.unitsOnBoard(c.state).includes(u)) return;
        c.askCards({ key: 'eq', prompt: 'Relentless Pursuit: Attach a friendly Equipment to ' + c.E.cardName(u) + ' (optional)?', candidates: ids(H.myEquipment(c).filter(g => g.attachedTo !== u.id)), min: 0, max: 1 }); },
      c => { const u = c.tc('unit')[0]; if (!u || !c.E.unitsOnBoard(c.state).includes(u)) return; const g = c.E.getCard(c.state, (c.mem.eq || [])[0]);
        if (g && c.E.isEquipment(g) && c.E.attach(c.state, g, u, c.controller)) c.log('puts ' + c.E.cardName(g) + ' an ' + c.E.cardName(u) + ' an.');
        c.E.addMod(u, { until: 'endOfTurn', trig: { defId: 'relentless_pursuit', idx: 0 } }); }] });

  // Counter Strike: Reaction. Waehle eine Einheit. Der naechste Schaden, den sie in diesem Zug erhalten wuerde, wird verhindert. Ziehe 1.
  define('sfd-194', { textDe: 'Reaction. Wähle eine Einheit. Der nächste Schaden, den sie in diesem Zug erhalten würde, wird verhindert. Ziehe 1.',
    targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { preventNext: true, until: 'endOfTurn' }); c.log('protects ' + c.E.cardName(u) + ' from the next damage this turn.'); } c.draw(1); } });

  // Hostile Takeover: Hidden. Uebernimm die Kontrolle ueber eine gegnerische Einheit an einem Battlefield. Mache sie bereit (sie bleibt dort; Kampf, wenn dort weitere Gegner sind, sonst Eroberung).
  // Am Zugende verlierst du die Kontrolle und sie wird in die Basis zurueckgerufen.
  define('sfd-202', { textDe: 'Hidden. Übernimm die Kontrolle über eine gegnerische Einheit an einem Battlefield und mache sie bereit. (Kampf, wenn dort weitere Gegner sind, sonst Eroberung.) Am Zugende verlierst du die Kontrolle und sie wird in die Basis zurückgerufen.',
    targets: [{ key: 'unit', prompt: 'Hostile Takeover: choose an enemy unit at a battlefield.', min: 1, max: 1, cand: c => ids(atBf(enemy(c))) }],
    resolve(c) { const u = c.tc('unit')[0]; if (!u || u.zone === 'base') return; const prev = u.controller;
      if (!c.E.takeControl(c.state, u, c.controller, { stay: true })) return;
      c.E.readyCard(c.state, u, c.controller);
      c.E.addDelayed(c.state, { at: 'endOfTurn', turn: c.state.turn, player: c.controller, kind: 'returnControl', unitId: u.id, to: prev });
      c.log('takes control of ' + c.E.cardName(u) + ' and readies it.');
      c.E.beginAttackAt(c.state, u); } });
})(typeof globalThis !== 'undefined' ? globalThis : this);
