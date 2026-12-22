(function (root) { const RB = root.RB = root.RB || {};
  // Karten der Domaene Fury (Spiritforged). Jede Karte mit RB.Cards.define('sfd-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md.
  // Offene Karten: node tools/todo-cards.js SFD Fury
  // Nicht umgesetzt (Engine-Wuensche in test/requests/sfd.fury.md): sfd-014 Minotaur Reckoner, sfd-018 Void Hatchling, sfd-029 Rek'Sai, Breacher.
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const isMech = c => RB.Engine._.E.cardTags(null, c).indexOf('Mech') >= 0;
  const gearAny = { key: 'gear', prompt: 'Choose a gear.', min: 1, max: 1, cand: c => ids(c.E.gearOnBoard(c.state)) };
  const mightOf = (c, u) => c.E.getMight(c.state, u);

  // Against the Odds: Reaction. Eine eigene Einheit auf einem Battlefield erhaelt +2 Macht je gegnerischer Einheit dort.
  define('sfd-001', { textDe: 'Reaction. Eine eigene Einheit auf einem Battlefield erhält in diesem Zug +2 Macht für jede gegnerische Einheit dort.',
    targets: [{ key: 'unit', prompt: 'Choose a friendly unit at a battlefield.', min: 1, max: 1, cand: c => ids(atBf(friendly(c))) }],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return;
      const n = c.E.unitsAtZone(c.state, u.zone).filter(x => RB.foe(x.controller, c.controller)).length;
      if (n) { c.E.addMod(u, { might: 2 * n, until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' +' + (2 * n) + ' Might (this turn).'); } } });

  // Armed Assailant: Accelerate + Weaponmaster (Rohtext/Engine)
  define('sfd-002', { textDe: 'Accelerate. Weaponmaster: Beim Spielen darfst du ein eigenes Equipment für [A] weniger an mich anlegen, auch wenn es schon angelegt ist.' });

  // Bushwhack: Hidden. Eigene Einheiten kommen in diesem Zug bereit ins Spiel. Spiele ein Gold (erschoepft).
  define('sfd-004', { textDe: 'Hidden. Eigene Einheiten kommen in diesem Zug bereit ins Spiel. Spiele einen Gold-Token (erschöpft).',
    resolve(c) { c.E.addPlMod(c.state, c.controller, { type: 'enterReady' }); c.E.playGold(c.state, c.controller, 1); c.log('plays a Gold (exhausted); friendly units enter ready this turn.'); } });

  // Detonate: Toete ein Gear. Sein Kontrolleur zieht 2.
  define('sfd-005', { textDe: 'Töte ein Gear. Dessen Kontrolleur zieht 2 Karten.', targets: [gearAny],
    resolve(c) { const g = c.tc('gear')[0]; if (!g) return; const p = g.controller; c.E.kill(c.state, g); c.E.draw(c.state, p, 2); c.log('kills ' + c.E.cardName(g) + '; its controller draws 2 cards.'); } });

  // Eager Drakehound: kommt bereit ins Spiel.
  define('sfd-006', { textDe: 'Ich komme bereit ins Spiel.', enterReady: true });

  // Gem Jammer: Wenn du mich spielst, gib einer Einheit in diesem Zug Ganking.
  define('sfd-007', { textDe: 'Wenn du mich spielst, gib einer Einheit in diesem Zug Ganking.',
    triggers: [{ on: 'play', text: 'I am played: a unit gets Ganking this turn.', targets: [unitAny(1, 'Choose a unit (Ganking this turn).')],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { keywords: ['Ganking'], until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' Ganking (this turn).'); } } }] });

  // Equipment ohne weiteren Text (Equip aus den Rohdaten)
  define('sfd-009', { textDe: 'Equip [C]. Assault 2 für die Einheit.', gives: ['Assault 2'] });                          // Serrated Dirk
  define('sfd-016', { ...RB.EquipFx['sfd-016'], textDe: 'Equip [C].' });                          // Recurve Bow
  define('sfd-030', { ...RB.EquipFx['sfd-030'], textDe: 'Equip [1][C]. +2 Macht für die Einheit.' });   // Skyfall of Areion

  // Void Drone: kostet [2] weniger, wenn von ausserhalb der Hand gespielt.
  define('sfd-010', { textDe: 'Ich kosten [2] weniger, wenn ich von einem anderen Ort als deiner Hand gespielt werde.',
    costMod: c => (c.card.zone !== 'hand' ? { energy: -2 } : null) });

  // Angle Shot: Reaction. Waehle eine Einheit und ein Equipment desselben Kontrolleurs: anlegen oder loesen. Ziehe 1.
  define('sfd-011', { textDe: 'Reaction. Wähle eine Einheit und ein Equipment mit demselben Kontrolleur: Lege das Equipment an die Einheit an oder löse es von ihr. Ziehe 1 Karte.',
    targets: [{ key: 'gear', prompt: 'Choose an Equipment.', min: 1, max: 1, cand: c => ids(c.E.gearOnBoard(c.state).filter(g => c.E.isEquipment(g))) },
      { key: 'unit', prompt: 'Choose a unit with the same controller as the Equipment.', min: 1, max: 1,
        cand: c => { const g = c.E.getCard(c.state, (c.choices.gear || [])[0]); return ids(c.E.unitsOnBoard(c.state).filter(u => !g || u.controller === g.controller)); } }],
    steps: [c => { const g = c.tc('gear')[0], u = c.tc('unit')[0];
        if (g && u && g.attachedTo === u.id) c.askOption({ key: 'm', prompt: 'Angle Shot: ' + c.E.cardName(g) + ' from ' + c.E.cardName(u) + ' detach or leave attached?', options: ['Detach', 'Keep attached'] }); },
      c => { const g = c.tc('gear')[0], u = c.tc('unit')[0];
        if (g && u) {
          if (g.attachedTo === u.id) { if (c.mem.m === 0) { c.E.detach(c.state, g); c.log('detaches ' + c.E.cardName(g) + ' from ' + c.E.cardName(u) + '.'); } }
          else if (g.controller === u.controller) { c.E.attach(c.state, g, u, c.controller); c.log('puts ' + c.E.cardName(g) + ' an ' + c.E.cardName(u) + ' an.'); }
          c.draw(1);
        } }] });

  // Battering Ram: kostet [1] weniger fuer jede in diesem Zug gespielte Karte, mindestens [1].
  define('sfd-012', { textDe: 'Ich kosten [1] weniger für jede Karte, die du in diesem Zug gespielt hast (mindestens [1]).',
    costMod: c => { const n = c.me.playedThisTurn || 0, e = c.def.energy || 0; return n ? { energy: -Math.min(n, Math.max(0, e - 1)) } : null; } });

  // Blast Corps Cadet: Zusatzkosten [1][C]; wenn bezahlt: 2 Schaden an eine Einheit auf einem Battlefield.
  define('sfd-013', { textDe: 'Du darfst [1][C] als Zusatzkosten zahlen. Wenn du mich spielst und die Zusatzkosten bezahlt wurden: 2 Schaden an eine Einheit auf einem Battlefield.',
    extraCost: { energy: 1, power: 1 },
    triggers: [{ on: 'play', text: 'I am played (additional cost paid): 2 damage to a unit at a battlefield.', condition: c => !!(c.ev && c.ev.extra) || !!c.paid, targets: [unitAtBf],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.damage(u, 2); } }] });

  // Perched Grimwyrm: nur auf ein Battlefield spielbar, das du in diesem Zug erobert hast.
  define('sfd-015', { textDe: 'Spiele mich nur auf ein Battlefield, das du in diesem Zug erobert hast.',
    destOk: (state, p, card, to) => to !== 'base' && state.players[p].conquered.indexOf(to) >= 0 });

  // Sudden Storm: Hidden, Action. 2 Schaden an eine Einheit auf einem Battlefield; greift sie an, stattdessen 4.
  define('sfd-017', { textDe: 'Hidden. Action. 2 Schaden an eine Einheit auf einem Battlefield; greift sie an, stattdessen 4.', targets: [unitAtBf],
    resolve(c) { const u = c.tc('unit')[0]; if (u) c.damage(u, u.attacking ? 4 : 2); } });

  // Assembly Rig: [1][C], recycle eine Einheit aus deinem Trash, Erschoepfen: spiele einen 3-Macht-Mech-Token in deine Basis.
  define('sfd-019', { textDe: '[1][C], recycle eine Einheit aus deinem Trash, Erschöpfen: Spiele einen 3-Macht-Mech-Token in deine Basis.',
    activated: [{ text: '[1][C], Exhaust, recycle a unit from your trash: Mech token to base.', cost: { exhaust: true, energy: 1, power: 1, domains: ['Fury'] },
      targets: [{ key: 'rec', prompt: 'Recycle a unit from your trash.', cost: true, costAction: 'recycle', min: 1, max: 1, cand: c => ids(c.me.trash.filter(x => c.E.isUnit(x))) }],
      resolve(c) { if (c.E.createToken(c.state, c.controller, 'mech', 'base')) c.log('plays a Mech token to base.'); } }] });

  // Draven, Vanquisher
  const dravenPay = on => ({ on, text: 'I ' + (on === 'attack' ? 'attack' : 'defend') + ': pay [C] for +2 Might?', condition: c => !!c.card,
    steps: [c => { if (c.card && c.canPay({ power: 1, domains: ['Fury'] })) c.askMay({ key: 'p', prompt: 'Draven, Vanquisher: pay [C] for +2 Might this turn?' }); },
      c => { if (c.yes('p') && c.card && c.pay({ power: 1, domains: ['Fury'] })) { c.E.addMod(c.card, { might: 2, until: 'endOfTurn' }); c.log('gives Draven +2 Might this turn.'); } }] });
  define('sfd-020', { textDe: 'Wenn ich einen Kampf gewinne, spiele einen Gold-Token (erschöpft). Wenn ich angreife oder verteidige, darfst du [C] zahlen: Ich erhalte +2 Macht in diesem Zug.',
    triggers: [{ on: 'winCombat', text: 'I win a combat: Gold (exhausted).', resolve(c) { c.E.playGold(c.state, c.controller, 1); c.log('plays a Gold (exhausted).'); } }, dravenPay('attack'), dravenPay('defend')] });

  // Ferrous Forerunner: Deathknell - zwei 3-Macht-Mech-Token in deine Basis.
  define('sfd-021', { textDe: 'Deathknell: Spiele zwei 3-Macht-Mech-Token in deine Basis.',
    triggers: [{ on: 'death', deathknell: true, text: 'Deathknell: two Mech tokens to base.',
      resolve(c) { for (let i = 0; i < 2; i++) c.E.createToken(c.state, c.controller, 'mech', 'base'); c.log('plays two Mech tokens to base.'); } }] });

  // Rell, Magnetic: Tank. Wenn ich angreife, darfst du ein Equipment mit Energiekosten <= 2 kostenlos spielen und an mich anlegen.
  const rellCands = c => c.me.hand.filter(g => defs[g.defId].type === 'gear' && RB.Engine._.E.cardTags(null, g).indexOf('Equipment') >= 0 && (defs[g.defId].energy || 0) <= 2 && c.canPlay(g, { ignoreEnergy: true, ignorePower: true }));
  define('sfd-024', { textDe: 'Tank. Wenn ich angreife, darfst du ein Equipment mit Energiekosten höchstens [2] ohne Kosten spielen und an mich anlegen.',
    triggers: [{ on: 'attack', text: 'I attack: play an Equipment (cost [2] or less) for free and attach it.', condition: c => !!c.card && rellCands(c).length > 0,
      steps: [c => { c.askCards({ key: 'eq', prompt: 'Rell, Magnetic: choose an Equipment (cost [2] or less) from your hand to play for free (optional).', candidates: ids(rellCands(c)), min: 0, max: 1 }); },
        c => { const g = c.E.getCard(c.state, (c.mem.eq || [])[0]); if (!g || g.zone !== 'hand' || !c.card) return;
          if (c.playFree(g, { ignoreEnergy: true, ignorePower: true })) { c.mem.gid = g.id; c.log('plays ' + c.E.cardName(g) + ' for free.'); } },
        c => { const g = c.E.getCard(c.state, c.mem.gid), me = c.E.getCard(c.state, c.src.id); if (g && me && g.zone === 'base' && me.zone !== 'hand'&& c.E.attach(c.state, g, me, c.controller)) { /* Engine loggt das Anlegen */ } }] }] });

  // Rengar, Pouncing: Reaction, Assault 2, kann auf ein Battlefield gespielt werden, das du angreifst.
  define('sfd-025', { textDe: 'Reaction. Assault 2. Ich kann auf ein Battlefield gespielt werden, das du angreifst.',
    extraDest: (state, p) => (state.showdown && state.showdown.attacker === p ? [state.showdown.bf] : []) });

  // Rumble, Hotheaded: Deine Mechs haben Assault. Wenn ich erobere: recycle eine andere eigene Einheit, spiele einen Mech aus dem Trash (Energie -Macht der Einheit).
  const mechsInTrash = c => c.me.trash.filter(x => c.E.isUnit(x) && isMech(x));
  define('sfd-026', { textDe: 'Deine Mechs haben Assault. Wenn ich erobere, darfst du eine andere eigene Einheit recyceln, um einen Mech aus deinem Trash zu spielen; seine Energiekosten sinken um die Macht der recycelten Einheit.',
    grants: (state, src, t) => (t.controller === src.controller && RB.Engine._.E.cardTags(null, t).indexOf('Mech') >= 0 && RB.Engine._.E.isUnit(t) ? ['Assault'] : []),
    triggers: [{ on: 'conquer', text: 'I conquer: recycle another unit, play a Mech from your trash?',
      condition: c => !!c.card && friendly(c).some(u => u.id !== c.card.id) && mechsInTrash(c).length > 0,
      steps: [c => { const cands = friendly(c).filter(u => c.card && u.id !== c.card.id && mechsInTrash(c).some(m => c.canPlay(m, { reduceEnergy: mightOf(c, u) })));
          c.askCards({ key: 'u', prompt: 'Rumble, Hotheaded: recycle another friendly unit to play a Mech from your trash (optional).', candidates: ids(cands), min: 0, max: 1 }); },
        c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (!u || RB.foe(u.controller, c.controller) || !c.E.isUnit(u)) return;
          c.mem.red = mightOf(c, u); c.E.recycleCard(c.state, u); c.log('recycles ' + c.E.cardName(u) + '.');
          c.askCards({ key: 'm', prompt: 'Choose a Mech from your trash (Energy -' + c.mem.red + ').', candidates: ids(mechsInTrash(c).filter(m => c.canPlay(m, { reduceEnergy: c.mem.red }))), min: 1, max: 1 }); },
        c => { const m = c.E.getCard(c.state, (c.mem.m || [])[0]); if (m && m.zone === 'trash' && c.playFree(m, { reduceEnergy: c.mem.red || 0 })) c.log('plays ' + c.E.cardName(m) + ' from the trash.'); }] }] });

  // Dunebreaker: Habe ich zwei oder weniger Karten auf der Hand, komme ich bereit ins Spiel. Wenn ich halte, ziehe 2.
  define('sfd-027', { textDe: 'Hast du höchstens zwei Karten auf der Hand, komme ich bereit ins Spiel. Wenn ich halte, ziehe 2 Karten.',
    entersReady: (state, p, card) => state.players[p].hand.filter(x => x.id !== card.id).length <= 2,
    triggers: [{ on: 'hold', text: 'I hold: Draw 2.', resolve(c) { c.draw(2); c.log('draws 2 cards.'); } }] });

  // Lucian, Gunslinger: Assault. Wenn ich angreife, verursache Schaden in Hoehe meines Assault an eine gegnerische Einheit hier.
  define('sfd-028', { textDe: 'Assault. Wenn ich angreife, verursache Schaden in Höhe meines Assault an eine gegnerische Einheit hier.',
    triggers: [{ on: 'attack', text: 'I attack: deal Assault damage to an enemy unit here.', condition: c => !!c.card,
      targets: [{ key: 'unit', prompt: 'Choose an enemy unit here.', min: 1, max: 1, cand: c => (c.card ? ids(c.E.unitsAtZone(c.state, c.card.zone).filter(u => RB.foe(u.controller, c.controller))) : []) }],
      resolve(c) { const u = c.tc('unit')[0]; if (!u || !c.card) return; const a = c.E.hasKeyword(c.state, c.card, 'Assault'), n = a === true ? 1 : (a || 0); if (n > 0) c.damage(u, n); } }] });

  // Minotaur Reckoner: Einheiten koennen nicht in die Basis ziehen (gilt fuer ALLE Einheiten, solange ich im Spiel bin).
  define('sfd-014', { textDe: 'Einheiten können nicht in die Basis ziehen.', blocksMoveToBase: true });

  // Void Hatchling: "wuerde aufdecken" -> erst die oberste Karte ansehen, darf sie recyceln (Ersatzeffekt der Engine: replaceReveal)
  define('sfd-018', { textDe: 'Wenn du Karten aus einem Deck aufdecken würdest, sieh dir zuerst die oberste Karte an. Du darfst sie recyceln. Dann decke die Karten auf.',
    replaceReveal: (state, src, p) => true });

  // Rek'Sai, Breacher: Einheiten, die nicht aus der Hand gespielt werden, haben Accelerate (Champion-Zone, Effekte aus Trash/Verbannung).
  define('sfd-029', { textDe: 'Accelerate. Assault. Eigene Einheiten, die von woanders als aus der Hand gespielt werden, haben Accelerate.',
    playGrants: (state, src, card) => (defs[card.defId].type === 'unit' && RB.ally(src.controller, card.owner) ? ['Accelerate'] : []) });
})(typeof globalThis !== 'undefined' ? globalThis : this);
