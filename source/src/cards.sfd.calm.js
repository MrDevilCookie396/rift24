(function (root) { const RB = root.RB = root.RB || {};
  // Karten der Domaene Calm (Spiritforged). Jede Karte mit RB.Cards.define('sfd-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md.
  // Offene Karten: node tools/todo-cards.js SFD Calm
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;


  const EE = () => RB.Engine._.E;
  const isEquip = card => defs[card.defId].type === 'gear' && RB.Engine._.E.cardTags(null, card).indexOf('Equipment') >= 0;

  // ---- Reine Datenkarten (Keywords/Equip kommen aus den Rohdaten) ----
  define('sfd-037', { textDe: 'Deflect. Gegner müssen [A] bezahlen, um mich mit einem Zauber oder einer Fähigkeit zu wählen.' });   // Navori Scout
  define('sfd-042', { ...RB.EquipFx['sfd-042'], textDe: 'Equip [C]. +1 Macht für die Einheit.' });                                                              // Brutalizer
  define('sfd-051', { textDe: 'Equip [C]. +1 Macht für die Einheit. Würde die Einheit sterben, töte stattdessen dies; heile sie, erschöpfe sie und rufe sie zurück.', equipReplaceDeath: () => true });                                                              // Guardian Angel
  define('sfd-056', { textDe: 'Quick-Draw. Equip [C]. +3 Macht für die Einheit.' });                                                  // Sterak's Gage

  // Desert's Call: Repeat [2]. Spiele einen 2-Macht-Sand-Soldier-Token.
  define('sfd-031', { textDe: 'Repeat [2]. Spiele einen Sand-Soldier-Token (2 Macht).',
    resolve(c) { c.playTokens('sand_soldier', 1); } });

  // Disarming Rake: Wenn du mich spielst, darfst du ein Gear toeten.
  define('sfd-032', { textDe: 'Wenn du mich spielst, darfst du ein Gear töten.',
    triggers: [{ on: 'play', text: 'I am played: you may kill a gear.',
      targets: [{ key: 'gear', prompt: 'Disarming Rake: choose up to one gear to kill.', min: 0, max: 1, cand: c => ids(c.E.gearOnBoard(c.state)) }],
      resolve(c) { const g = c.tc('gear')[0]; if (g) { c.log('kills ' + c.E.cardName(g) + '.'); c.E.kill(c.state, g); } } }] });

  // Feral Strength: Reaction. Repeat [2]. Eine Einheit erhaelt +2 Macht diesen Zug.
  define('sfd-034', { textDe: 'Reaction. Repeat [2]. Eine Einheit erhält in diesem Zug +2 Macht.', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: 2, until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' +2 Might (this turn).'); } } });

  // Guardian of the Passage: Wenn ich halte, darfst du eine Einheit oder ein Gear aus deinem Trash auf die Hand nehmen.
  define('sfd-035', { textDe: 'Wenn ich halte, darfst du eine Einheit oder ein Gear aus deinem Trash auf die Hand nehmen.',
    triggers: [{ on: 'hold', who: 'self', text: 'I hold: return a unit or gear from your trash to hand?',
      condition: c => c.me.trash.some(x => ['unit', 'gear'].indexOf(defs[x.defId].type) >= 0),
      steps: [c => c.askCards({ key: 'r', prompt: 'Guardian of the Passage: choose up to one unit or gear from your trash for your hand.', min: 0, max: 1,
          candidates: c.me.trash.filter(x => ['unit', 'gear'].indexOf(defs[x.defId].type) >= 0).map(x => x.id), cards: c.me.trash.filter(x => ['unit', 'gear'].indexOf(defs[x.defId].type) >= 0).map(x => ({ id: x.id, defId: x.defId })) }),
        c => { const k = c.E.getCard(c.state, (c.mem.r || [])[0]); if (k && k.zone === 'trash') { c.E.moveToHand(c.state, k); c.log('takes ' + c.E.cardName(k) + ' from the trash to hand.'); } }] }] });

  // Lonely Poro: Deathknell - Starb ich allein, ziehe 1.
  define('sfd-036', { textDe: 'Deathknell: Wenn ich allein gestorben bin (keine andere eigene Einheit am selben Ort), ziehe 1 Karte.',
    triggers: [{ on: 'death', deathknell: true, text: 'Deathknell: died alone, Draw 1.', condition: c => !!c.ev.alone, resolve(c) { c.draw(1); c.log('draws 1 card.'); } }] });

  // Ribbon Dancer: Wenn ich mich zu einem Battlefield bewege, gib einer anderen eigenen Einheit +1 Macht diesen Zug.
  define('sfd-038', { textDe: 'Wenn ich mich zu einem Battlefield bewege, erhält eine andere eigene Einheit +1 Macht in diesem Zug.',
    triggers: [{ on: 'move', who: 'self', text: 'I move to a battlefield: another friendly unit gets +1 Might.', condition: c => c.ev.to !== 'base',
      targets: [{ key: 'u', prompt: 'Ribbon Dancer: choose another friendly unit (+1 Might).', min: 1, max: 1, cand: c => ids(friendly(c)).filter(id => id !== c.src.id) }],
      resolve(c) { const u = c.tc('u')[0]; if (u) { c.E.addMod(u, { might: 1, until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' +1 Might (this turn).'); } } }] });

  // Royal Entourage: Wenn du mich spielst, mache eine Legende bereit oder erschoepfe sie.
  define('sfd-039', { textDe: 'Wenn du mich spielst, mache eine Legende bereit oder erschöpfe sie.',
    triggers: [{ on: 'play', text: 'I am played: ready or exhaust a Legend.',
      steps: [c => c.askOption({ key: 'l', prompt: 'Royal Entourage: which Legend?', options: c.state.players.length === 2 ? ['Your Legend', 'Enemy Legend'] : c.E.playerChoices(c.state, c.controller) }),
        c => c.askOption({ key: 'a', prompt: 'Ready or exhaust the Legend?', options: ['Ready', 'Exhaust'] }),
        c => { const lg = c.state.players[(c.controller + (c.mem.l || 0)) % c.state.players.length].legend, ex = (c.mem.a || 0) === 1; lg.exhausted = ex; c.log((ex ? 'exhausts ' : 'readies ') + c.E.cardName(lg) + (ex ? '.' : ' ready.')); }] }] });

  // Thwonk!: Action. Repeat [2]. Betaeube eine angreifende Einheit.
  define('sfd-040', { textDe: 'Action. Repeat [2]. Betäube eine angreifende Einheit.',
    targets: [{ key: 'u', prompt: 'Choose an attacking unit.', min: 1, max: 1, cand: c => ids(c.E.unitsOnBoard(c.state).filter(u => u.attacking)) }],
    resolve(c) { const u = c.tc('u')[0]; if (u) { c.E.stunCard(c.state, u, c.controller); c.log('stuns ' + c.E.cardName(u) + '.'); } } });

  // Apprentice Smith: Wenn ich mich bewege, decke die oberste Karte deines Main Decks auf. Gear: ziehe sie, sonst recycle sie.
  define('sfd-041', { textDe: 'Wenn ich mich bewege, decke die oberste Karte deines Main Decks auf. Ist es ein Gear, ziehe sie; sonst recycle sie.',
    triggers: [{ on: 'move', who: 'self', text: 'I move: reveal the top card.',
      resolve(c) { const top = c.E.revealTop(c.state, c.controller, 1)[0]; if (!top) return;
        if (defs[top.defId].type === 'gear') { c.log('reveals ' + c.E.cardName(top) + ' and draws it.'); c.E.moveToHand(c.state, top); }
        else { c.log('reveals ' + c.E.cardName(top) + ' and recycles it.'); c.E.recycleCard(c.state, top); } } }] });

  // Emperor's Divide: Hidden. Action. Bewege beliebig viele eigene Einheiten an einem Battlefield in deine Basis.
  define('sfd-043', { textDe: 'Hidden. Action. Bewege beliebig viele eigene Einheiten an einem Battlefield in deine Basis.',
    targets: [H.pickBf({ prompt: 'Emperor\'s Divide: from which battlefield?', verb: 'Move units from', cands: c => c.state.battlefields.map(b => b.id).filter(b => c.E.unitsAtZone(c.state, b).some(u => RB.ally(u.controller, c.controller))) })],
    steps: [
      c => { const bf = H.chosenBf(c, '_bf'); if (!bf) return; c.mem.zone = bf; const us = c.E.unitsAtZone(c.state, bf).filter(u => RB.ally(u.controller, c.controller));
        c.askCards({ key: 'm', prompt: 'Choose any number of friendly units to move to base.', candidates: ids(us), min: 0, max: us.length }); },
      c => { for (const id of c.mem.m || []) { const u = c.E.getCard(c.state, id); if (u && u.zone === c.mem.zone && RB.ally(u.controller, c.controller)) { c.E.moveUnit(c.state, u, 'base'); c.log('moves ' + c.E.cardName(u) + ' to base.'); } } }] });

  // Not So Fast: Reaction. Kontere einen gegnerischen Zauber oder eine Faehigkeit, die eine eigene Einheit oder ein eigenes Gear waehlt.
  define('sfd-045', { textDe: 'Reaction. Kontere einen gegnerischen Zauber oder eine Fähigkeit, die eine eigene Einheit oder ein eigenes Gear wählt.',
    resolve(c) { for (const it of c.E.chainItems(c.state)) {
      if (RB.ally(it.controller, c.controller) || it.cardId === c.cardId) continue;
      if (c.E.chainChooses(c.state, it, t => RB.ally(t.controller, c.controller) && (c.E.isUnit(t) || c.E.isGear(t)))) { c.E.counterItem(c.state, it.id); c.log('counters ' + (it.kind === 'spell' ? 'a spell' : 'an ability') + '.'); } } } });

  // Poro Snax: Wenn du dies spielst, ziehe 1. [1][C], [T], toete dies: ziehe 1.
  define('sfd-046', { textDe: 'Wenn du dies spielst, ziehe 1. [1][C], Erschöpfen, töte dies: Ziehe 1.',
    triggers: [{ on: 'play', text: 'Played: Draw 1.', resolve(c) { c.draw(1); c.log('draws 1 card.'); } }],
    activated: [{ text: '[1][C], Exhaust, kill this: Draw 1.', cost: { exhaust: true, energy: 1, power: 1, domains: ['Calm'], killSelf: true }, resolve(c) { c.draw(1); c.log('draws 1 card.'); } }] });

  // Simian Ancestor: Wenn du mich buffst, mache mich bereit.
  define('sfd-047', { textDe: 'Wenn du mich buffst, mache mich bereit.',
    triggers: [{ on: 'buff', who: 'self', text: 'I am Buffed: Ready me.', resolve(c) { const u = c.card; if (u && c.E.readyCard(c.state, u, c.controller)) c.log('readies ' + c.E.cardName(u) + ' ready.'); } }] });

  // Stellacorn Herder: Wenn ich mich bewege, ziehe 1.
  define('sfd-048', { textDe: 'Wenn ich mich bewege, ziehe 1 Karte.',
    triggers: [{ on: 'move', who: 'self', text: 'I move: Draw 1.', resolve(c) { c.draw(1); c.log('draws 1 card.'); } }] });

  // Aphelios, Exalted: Wenn du ein Equipment an mich anlegst, waehle eine noch nicht gewaehlte Option (pro Zug): 2 Runen bereit / 1 Rune erschoepft channeln / eigene Einheit buffen.
  const APH = ['Ready 2 Runes', 'Channel 1 Rune exhausted', 'Buff a friendly unit'];
  define('sfd-049', { textDe: 'Wenn du ein Equipment an mich anlegst, wähle eine in diesem Zug noch nicht gewählte Option: Mache 2 Runen bereit. Channele 1 Rune erschöpft. Buffe eine eigene Einheit.',
    triggers: [{ on: 'attach', who: 'self', text: 'Equipment attached: choose an option.',
      condition: c => { const g = c.E.getCard(c.state, c.ev.gearId); if (!g || g.controller !== c.controller) return false; return [0, 1, 2].some(i => !c.E.turnFlag(c.state, 'aph_' + c.src.id + '_' + i)); },
      steps: [c => { const idx = [0, 1, 2].filter(i => !c.E.turnFlag(c.state, 'aph_' + c.src.id + '_' + i)); c.mem.idx = idx;
          c.askOption({ key: 'o', prompt: 'Aphelios, Exalted: choose an option.', options: idx.map(i => APH[i]) }); },
        c => { const i = c.mem.idx[c.mem.o || 0]; c.E.setTurnFlag(c.state, 'aph_' + c.src.id + '_' + i, 1); c.mem.pick = i;
          if (i === 0) { let n = 0; for (const r of c.me.runes) if (n < 2 && r.exhausted) { r.exhausted = false; n++; } c.log('readies ' + n + ' rune(s) ready.'); }
          else if (i === 1) c.E.channel(c.state, c.controller, 1, true);
          else { const us = friendly(c); if (us.length) c.askCards({ key: 'b', prompt: 'Aphelios, Exalted: choose a friendly unit to Buff.', candidates: ids(us), min: 1, max: 1 }); } },
        c => { const u = c.E.getCard(c.state, (c.mem.b || [])[0]); if (c.mem.pick === 2 && u) { c.E.buffCard(c.state, u, c.controller); c.log('buffs ' + c.E.cardName(u) + '.'); } }] }] });

  // Azir, Ascendant: [C]: Action - Tausche den Ort mit einer eigenen Einheit; du darfst eines ihrer Equipments an mich anlegen. Einmal pro Zug.
  define('sfd-050', { textDe: '[C]: Aktion – Wähle eine eigene Einheit. Tausche meinen Ort mit ihrem; du darfst eines ihrer Equipments an mich anlegen. Nur einmal pro Zug.',
    activated: [{ text: '[C]: swap locations with a friendly unit.', cost: { power: 1, domains: ['Calm'] }, oncePerTurn: true,
      targets: [{ key: 'u', prompt: 'Azir, Ascendant: choose a friendly unit to swap with.', min: 1, max: 1, cand: c => ids(H.mine(c)).filter(id => id !== c.card.id) }],
      steps: [c => { const me = c.card, u = c.tc('u')[0]; if (!me || !u || !c.E.isUnit(u)) return;
          const a = me.zone, b = u.zone; const eq = c.E.equipmentOf(c.state, u).map(g => g.id); c.mem.eq = eq; c.mem.uid = u.id;
          if (a !== b) { c.E.moveUnit(c.state, me, b); c.E.moveUnit(c.state, u, a); c.log('swaps places with ' + c.E.cardName(u) + '.'); }
          if (eq.length) c.askCards({ key: 'g', prompt: 'Azir: attach one of their Equipment to me (optional)?', candidates: eq, min: 0, max: 1 }); },
        c => { const g = c.E.getCard(c.state, (c.mem.g || [])[0]), me = c.card; if (g && me && g.attachedTo === c.mem.uid) { c.E.attach(c.state, g, me, c.controller); c.log('puts ' + c.E.cardName(g) + ' an Azir an.'); } }] }] });

  // Heart of Dark Ice: [T]: Eine Einheit erhaelt +3 Macht diesen Zug.
  define('sfd-052', { textDe: 'Erschöpfen: Eine Einheit erhält in diesem Zug +3 Macht.',
    activated: [{ text: 'Exhaust: a unit gets +3 Might this turn.', cost: { exhaust: true }, targets: [unitAny(1)],
      resolve(c) { const u = c.tc('u')[0] || c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: 3, until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' +3 Might (this turn).'); } } }] });

  // Janna, Savior: Reaction. Wenn du mich spielst, heile deine Einheiten hier, dann bewege eine gegnerische Einheit von hier in ihre Basis.
  define('sfd-053', { textDe: 'Reaction. Wenn du mich spielst, heile deine Einheiten hier, dann bewege eine gegnerische Einheit von hier in ihre Basis.',
    triggers: [{ on: 'play', text: 'I am played: heal units here, move an enemy unit to base.',
      steps: [c => { const here = c.ev.to; for (const u of c.E.unitsAtZone(c.state, here).filter(x => x.controller === c.controller)) c.E.healCard(c.state, u); c.log('heals the friendly units here.');
          const en = c.E.unitsAtZone(c.state, here).filter(x => RB.foe(x.controller, c.controller));
          if (here !== 'base' && en.length) c.askCards({ key: 'e', prompt: 'Janna, Savior: choose an enemy unit here to send to its base.', candidates: ids(en), min: 1, max: 1 }); },
        c => { const u = c.E.getCard(c.state, (c.mem.e || [])[0]); if (u && RB.foe(u.controller, c.controller) && u.zone !== 'base') { c.E.moveUnit(c.state, u, 'base'); c.log('moves ' + c.E.cardName(u) + ' to base.'); } }] }] });

  // Jax, Unmatched: Deflect. Jedes Equipment auf deiner Hand hat Quick-Draw.
  define('sfd-054', { textDe: 'Deflect. Jedes Equipment auf deiner Hand hat Quick-Draw.',
    handGrants: (state, src, card) => (isEquip(card) && src.controller === card.owner ? ['QuickDraw'] : []) });

  // Needlessly Large Yordle: Shield 5, Tank. Ich kosten [2][C] weniger fuer jeden Punkt, den du diesen Zug durch Halten erzielt hast.
  define('sfd-055', { textDe: 'Shield 5. Tank. Ich kosten [2][C] weniger für jeden Punkt, den du in diesem Zug durch Halten erzielt hast.',
    costMod: c => { const n = c.me.heldThisTurn || 0; return n ? { energy: -2 * n, power: -n } : null; } });

  // Irelia, Fervent: Deflect. Wenn du mich waehlst oder bereit machst, erhalte ich +1 Macht diesen Zug.
  const ireliaBoost = c => { const u = c.card || c.E.getCard(c.state, c.src.id); if (u) { c.E.addMod(u, { might: 1, until: 'endOfTurn' }); c.log('gets +1 Might this turn.'); } };
  define('sfd-057', { textDe: 'Deflect. Wenn du mich wählst oder bereit machst, erhalte ich in diesem Zug +1 Macht.',
    triggers: [{ on: 'chosen', who: 'you', text: 'I am chosen: +1 Might.', condition: c => c.ev.cardId === c.src.id && c.ev.player === c.controller, resolve: ireliaBoost },
      { on: 'ready', who: 'self', text: 'I am readied: +1 Might.', resolve: ireliaBoost }] });

  // Ornn, Blacksmith: Wenn du mich spielst oder ich halte: sieh dir die obersten 4 Karten an, du darfst ein Gear aufdecken und ziehen, recycle den Rest.
  const ornn = text => ({ text, steps: [c => { const top = c.E.lookTop(c.state, c.controller, 4); c.mem.ids = top.map(x => x.id); const gs = top.filter(x => defs[x.defId].type === 'gear');
        if (gs.length) c.askCards({ key: 'g', prompt: 'Ornn, Blacksmith: choose up to one gear to draw (the rest is recycled).', candidates: ids(gs), min: 0, max: 1, cards: top.map(x => ({ id: x.id, defId: x.defId })) }); },
      c => { for (const id of c.mem.ids || []) { const k = c.E.getCard(c.state, id); if (!k || k.zone !== 'deck') continue; if ((c.mem.g || [])[0] === id) { c.E.moveToHand(c.state, k); c.E.announceReveal(c.state, c.controller, [k], 'deck'); } else c.E.recycleCard(c.state, k); } }] });
  define('sfd-058', { textDe: 'Wenn du mich spielst oder ich halte: Sieh dir die obersten 4 Karten deines Main Decks an. Du darfst ein Gear aufdecken und ziehen. Recycle den Rest.',
    triggers: [Object.assign({ on: 'play' }, ornn('I am played: look at the top 4 cards.')), Object.assign({ on: 'hold', who: 'self' }, ornn('I hold: look at the top 4 cards.'))] });

  // Tianna Crownguard: Deflect. Solange ich an einem Battlefield bin, koennen Gegner keine Punkte erzielen.
  define('sfd-060', { textDe: 'Deflect. Solange ich an einem Battlefield bin, können Gegner keine Punkte erzielen.',
    cantScore: (state, src, p) => RB.foe(src.controller, p) && src.zone !== 'base' });

  // Legion Quartermaster: Als Zusatzkosten gib ein eigenes Gear auf die Hand seines Besitzers zurueck (Pflicht; ohne Gear nicht spielbar).
  define('sfd-044', { textDe: 'Als Zusatzkosten: Gib ein eigenes Gear auf die Hand seines Besitzers zurück.',
    targets: [{ key: 'gear', prompt: 'Choose a friendly gear: return to hand (additional cost).', cost: true, costAction: 'returnToHand', min: 1, max: 1, cand: c => ids(c.E.gearOnBoard(c.state).filter(g => RB.ally(g.controller, c.controller))) }] });

  // Svellsongur: Equip [1][C]. Der Text der Einheit wird auf das Equipment kopiert, solange es angelegt ist (die Einheit hat ihren Text effektiv doppelt).
  define('sfd-059', { textDe: 'Equip [1][C]. Solange ich angelegt bin, wird der Text der Einheit auf mich kopiert (ihr Text gilt doppelt).', copyText: true });
})(typeof globalThis !== 'undefined' ? globalThis : this);
