(function (root) { const RB = root.RB = root.RB || {};
  // Vendetta (VEN), Gruppe fury. Jede Karte mit RB.Cards.define('ven-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md ("Vendetta") und docs/AGENT_BRIEF_CARDS.md.
  // [Empower]-Kosten, [Flow]-Kosten und "[Empowered][>] I have +N [S] / [Keywords]" liest cards.js aus dem Kartentext; die Beweis-Karten stehen in cards.ven.core.js.
  // Offene Karten: node tools/todo-cards.js VEN <Gruppe>   (Engine-Wuensche: test/requests/ven.fury.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;   // Engine-Helfer fuer statische Hooks (grants, mightMod, costAura ... bekommen kein ctx)
  const nm = (c, u) => c.E.cardName(u);
  const fewerRunes = c => c.E.foes(c.state, c.controller).some(o => c.E.runeCount(c.state, c.controller) < c.E.runeCount(c.state, o));
  const fewRunes = c => c.E.runeCount(c.state, c.controller) <= 4;

  // Forsaken Baccai: Zu Beginn deiner Beginning Phase, wenn du weniger Runen als ein Gegner kontrollierst: +1 Macht diesen Zug.
  define('ven-005', { textDe: 'Zu Beginn deiner Beginning Phase: Kontrollierst du weniger Runen als ein Gegner, erhalte ich +1 Macht in diesem Zug.',
    triggers: [{ on: 'beginning', who: 'you', text: 'Beginning Phase: fewer Runes than the opponent: +1 Might.', condition: fewerRunes,
      resolve(c) { if (c.card) { c.E.addMod(c.card, { might: 1, until: 'endOfTurn' }); c.log('gives ' + nm(c, c.card) + ' +1 Might (this turn).'); } } }] });
  // Oasis Raider: wie oben, +2 Macht und Ganking.
  define('ven-006', { textDe: 'Zu Beginn deiner Beginning Phase: Kontrollierst du weniger Runen als ein Gegner, erhalte ich +2 Macht und Ganking in diesem Zug.',
    triggers: [{ on: 'beginning', who: 'you', text: 'Beginning Phase: fewer Runes than the opponent: +2 Might and Ganking.', condition: fewerRunes,
      resolve(c) { if (c.card) { c.E.addMod(c.card, { might: 2, keywords: ['Ganking'], until: 'endOfTurn' }); c.log('gives ' + nm(c, c.card) + ' +2 Might and Ganking (this turn).'); } } }] });

  // Ruthless Strike: Zusatzkosten "discard 1 card" (optional); 3 Schaden an eine Einheit auf einem Battlefield, mit Zusatzkosten 5.
  define('ven-008', { textDe: 'Aktion. Zusatzkosten: du darfst 1 Karte abwerfen. 3 Schaden an eine Einheit auf einem Battlefield; wenn du die Zusatzkosten bezahlt hast, stattdessen 5.',
    targets: [{ key: 'disc', cost: true, costAction: 'discard', min: 0, max: 1, prompt: 'Ruthless Strike: discard 1 card (additional cost) to deal 5 damage instead of 3?', cand: c => ids(c.me.hand).filter(id => id !== c.cardId) }, unitAtBf],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; c.damage(u, c.t('disc').length ? 5 : 3); } });

  // Baccai Reaper: Wenn ich angreife, darfst du [C] zahlen: Assault 2 in diesem Zug.
  define('ven-009', { textDe: 'Wenn ich angreife, darfst du [C] bezahlen: Ich habe Assault 2 in diesem Zug.',
    triggers: [{ on: 'attack', text: 'I attack: [C] for Assault 2?', condition: c => c.canPay({ power: 1, domains: ['Fury'] }),
      steps: [c => c.askMay({ key: 'p', prompt: 'Baccai Reaper: pay [C] to get Assault 2 this turn?' }),
        c => { if (!c.yes('p') || !c.card || !c.pay({ power: 1, domains: ['Fury'] })) return; c.E.addMod(c.card, { keywords: ['Assault 2'], until: 'endOfTurn' }); c.log('gives ' + nm(c, c.card) + ' Assault 2 (this turn).'); }] }] });

  // Consuming Curse: 2 Schaden, +1 Bonusschaden je Karte gleichen Namens im eigenen Trash.
  define('ven-010', { textDe: 'Aktion. 2 Schaden an eine Einheit auf einem Battlefield; +1 Bonusschaden für jede Karte mit diesem Namen in deinem Trash.', targets: [unitAtBf],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; const n = c.me.trash.filter(x => x.defId === c.defId).length;
      c.E.dealDamage(c.state, u, 2, { controller: c.controller, kind: 'spell', source: c.cardId, bonus: n + ((c.task && c.task.bonus) || 0), tally: n && !(c.task && c.task.bonus) ? { count: n, per: 1, label: 'in trash', from: 'trash', isBonus: true } : null }); } });   // tally: UI only

  // Pendulum Blade: reines Equipment (Equip [C], +1 Macht).
  define('ven-011', { ...RB.EquipFx['ven-011'], textDe: 'Equip [C]. +1 Macht.' });

  // Perfect Execution: Mache eine Einheit bereit; sie erhaelt Assault 3 in diesem Zug. (Flow aus dem Text)
  define('ven-012', { textDe: 'Mache eine Einheit bereit; sie erhält Assault 3 in diesem Zug. Flow [3][C] (aus dem Trash spielbar, danach verbannt).', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; c.E.readyCard(c.state, u, c.controller); c.E.addMod(u, { keywords: ['Assault 3'], until: 'endOfTurn' }); c.log('readies ' + nm(c, u) + ' ready and gives Assault 3 (this turn).'); } });

  // Shadow Assassin: Ich komme bereit ins Spiel, wenn du eine Karte mit meinem Namen im Trash hast.
  define('ven-013', { textDe: 'Ich komme bereit ins Spiel, wenn du eine Karte mit meinem Namen in deinem Trash hast.',
    entersReady: (state, p, card) => state.players[p].trash.some(x => x.defId === card.defId) });

  // Eclipse Dragon: Accelerate (Rohtext). Wenn ich mich bewege und du 4 oder weniger Runen kontrollierst: ziehe 1.
  define('ven-016', { textDe: 'Accelerate. Wenn ich mich bewege und du 4 oder weniger Runen kontrollierst: ziehe 1 Karte.',
    triggers: [{ on: 'move', text: 'I move: 4 or fewer Runes: Draw 1.', condition: fewRunes, resolve(c) { c.draw(1); c.log('draws 1 card.'); } }] });

  // Morgana, Vindictive: Ambush (Rohtext). Wenn du mich spielst, verursache einer Einheit Schaden in Hoehe des auf ihr markierten Schadens.
  define('ven-017', { textDe: 'Ambush. Wenn du mich spielst: Eine Einheit erhält Schaden in Höhe des auf ihr markierten Schadens.',
    triggers: [{ on: 'play', text: 'I am played: deal damage equal to the damage marked on a unit.', targets: [unitAny(1, 'Morgana: choose a unit (damage = its marked damage).')],
      resolve(c) { const u = c.tc('unit')[0]; if (u && u.damage > 0) c.damage(u, u.damage); } }] });

  // Renekton, Rage Fueled: Accelerate (Rohtext). Wenn ich angreife und du 4 oder weniger Runen kontrollierst: 2 Schaden an alle gegnerischen Einheiten hier.
  define('ven-019', { textDe: 'Accelerate. Wenn ich angreife und du 4 oder weniger Runen kontrollierst: 2 Schaden an alle gegnerischen Einheiten hier.',
    triggers: [{ on: 'attack', text: 'I attack: 4 or fewer Runes: 2 damage to all enemy units here.', condition: fewRunes,
      resolve(c) { const bf = c.card ? c.card.zone : c.ev.bf; for (const u of c.E.unitsAtZone(c.state, bf).filter(x => RB.foe(x.controller, c.controller))) c.damage(u, 2); } }] });

  // Twilight Reveler: Wenn ich angreife, mache eine andere eigene Einheit bereit.
  define('ven-020', { textDe: 'Wenn ich angreife: Mache eine andere eigene Einheit bereit.',
    triggers: [{ on: 'attack', text: 'I attack: ready another friendly unit.',
      targets: [{ key: 'unit', prompt: 'Twilight Reveler: choose another friendly unit (Ready it).', min: 1, max: 1, cand: c => ids(friendly(c)).filter(id => id !== c.cardId) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.readyCard(c.state, u, c.controller); c.log('readies ' + nm(c, u) + ' ready.'); } } }] });

  // Akali, Deadly Weapon: Empower und "Empowered: +1 Might" kommen aus dem Text. Wenn ich mich bewege: du darfst 1 Schaden (Empowered: 2) an eine Einheit auf dem Ziel- oder Ausgangs-Battlefield.
  define('ven-021', { textDe: 'Empower [2][C]. Wenn ich mich bewege: Du darfst einer Einheit an einem Battlefield, zu dem oder von dem ich mich bewegt habe, 1 Schaden zufügen (Empowered: 2). Empowered: +1 Macht.',
    triggers: [{ on: 'move', text: 'I move: up to 1 damage (Empowered: 2) to a unit at the start/destination battlefield.',
      targets: [{ key: 'unit', prompt: 'Akali: choose a unit at the start or destination battlefield (damage).', min: 0, max: 1,
        cand: c => { const bfs = [c.ev.from, c.ev.to].filter((x, i, a) => x && x !== 'base' && a.indexOf(x) === i); return ids([].concat(...bfs.map(z => c.E.unitsAtZone(c.state, z)))); } }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.damage(u, c.card && c.E.isEmpowered(c.card) ? 2 : 1); } }] });


  // ---- Engine-Abschluss: Restkarten (Fury) ----
  // Dune Surfer: Du ignorierst Tank, waehrend du hier Kampfschaden verteilst (def.ignoreTank).
  define('ven-004', { textDe: 'Du ignorierst Tank, während du hier Kampfschaden zuweist.',
    ignoreTank: (state, src, u, p) => src.controller === p && /^bf/.test(src.zone) && u.zone === src.zone });
  // Decree of Rage: Action. Kann nicht gekontert werden. 4 Schaden an eine gegnerische Calm-Einheit.
  define('ven-015', { textDe: 'Action. Kann nicht gekontert werden. Füge einer gegnerischen Calm-Einheit 4 Schaden zu.', uncounterable: true,
    targets: [{ key: 'unit', prompt: 'Choose an enemy Calm unit (4 damage).', min: 1, max: 1, cand: c => ids(enemy(c).filter(u => defs[u.defId].domains.indexOf('Calm') >= 0)) }],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.damage(u, 4); c.log('deals ' + c.E.cardName(u) + ' 4 damage.'); } } });
  // Endless Riches: Beim Spielen verbanne Hand und Trash, dann Burn 7. Ueberspringe deine Draw-Phase. Du darfst Karten aus deinem Trash spielen.
  // Wuerde eine Karte von woanders als aus dem Main Deck in deinen Trash gehen, wird sie stattdessen verbannt.
  define('ven-022', { textDe: 'Wenn du mich spielst, verbanne deine Hand und deinen Trash, dann Burn 7. Überspringe deine Draw-Phase. Du darfst Karten aus deinem Trash spielen. Würde eine Karte nicht aus dem Main Deck in deinen Trash gehen, wird sie stattdessen verbannt.',
    skipDraw: (state, src, p) => src.controller === p && src.zone === 'base' && !src.attachedTo,
    trashPlay: (state, src, p) => src.controller === p && src.zone === 'base' && !src.attachedTo,
    replaceTrash: (state, src, p, card, from) => src.controller === p && card.owner === p && src.zone === 'base' && !src.attachedTo && from !== 'deck',
    triggers: [{ on: 'play', text: 'I am played: banish your hand and trash, then Burn 7.',
      resolve(c) { const pl = c.me; let n = 0; for (const x of pl.hand.slice().concat(pl.trash.slice())) if (c.E.banish(c.state, x)) n++; c.log('banishes hand and trash (' + n + ' cards).'); c.E.burn(c.state, c.controller, 7); } }] });
  // Zed, From the Shadows: Zusatzkosten (optional): wirf 1 Karte ab. Wenn bezahlt: spiele einen 0-Macht-Shadow-Clone-Token.
  define('ven-023', { textDe: 'Du darfst als Zusatzkosten 1 Karte abwerfen. Wenn du mich spielst und die Zusatzkosten bezahlt hast, spiele einen Shadow-Clone-Token (0 Macht).',
    targets: [{ key: 'dc', prompt: 'Zed: discard 1 card as an additional cost?', cost: true, costAction: 'discard', min: 0, max: 1, cand: c => ids(c.me.hand).filter(id => id !== c.cardId) }],
    triggers: [{ on: 'play', text: 'I am played (additional cost paid): Shadow Clone token.', condition: c => c.paidCost('dc').length > 0,
      resolve(c) { c.playTokens('shadow_clone', 1); } }] });

})(typeof globalThis !== 'undefined' ? globalThis : this);
