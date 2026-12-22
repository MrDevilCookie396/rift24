(function (root) { const RB = root.RB = root.RB || {};
  // Unleashed (UNL), Gruppe fury. Jede Karte mit RB.Cards.define('unl-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md und docs/AGENT_BRIEF_CARDS.md.
  // Offene Karten: node tools/todo-cards.js UNL <Gruppe>   (Engine-Wuensche: test/requests/unl.fury.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;   // Engine-Helfer fuer statische Hooks

  const atBfZone = z => /^bf/.test(z || '');
  const nm = (c, u) => c.E.cardName(u);

  // Arena Kingpin: Ich komme bereit ins Spiel. Erschoepfen: Eine Einheit erhaelt +3 Macht in diesem Zug.
  define('unl-001', { textDe: 'Ich komme bereit ins Spiel. Erschöpfen: Eine Einheit erhält +3 Macht in diesem Zug.', enterReady: true,
    activated: [{ text: 'Exhaust: a unit gets +3 Might this turn.', cost: { exhaust: true }, targets: [unitAny(1)],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: 3, until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' +3 Might (this turn).'); } } }] });

  // Mischievous Marai: Hidden. Wenn du mich auf ein Battlefield spielst, 2 Schaden an eine gegnerische Einheit hier.
  define('unl-003', { textDe: 'Hidden. Wenn du mich auf ein Battlefield spielst, verursache 2 Schaden an eine gegnerische Einheit hier.',
    triggers: [{ on: 'play', text: 'I am played to a battlefield: 2 damage to an enemy unit here.', condition: c => !!c.ev && atBfZone(c.ev.to),
      targets: [{ key: 'unit', prompt: 'Choose an enemy unit here (2 damage).', min: 1, max: 1,
        cand: c => (c.ev && atBfZone(c.ev.to) ? ids(c.E.unitsAtZone(c.state, c.ev.to).filter(u => RB.foe(u.controller, c.controller))) : []) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.damage(u, 2); } }] });

  // Revna the Lorekeeper: Ganking. Wenn du einen Zauber spielst und [4] oder mehr bezahlt hast, mache mich bereit.
  define('unl-005', { textDe: 'Ganking. Wenn du einen Zauber spielst und dafür [4] oder mehr bezahlt hast, mache mich bereit.',
    triggers: [{ on: 'spellPlayed', who: 'you', text: 'Spell paid with [4]+: Revna becomes ready.', condition: c => !!c.card && c.ev.spent >= 4,
      resolve(c) { if (c.card && c.card.exhausted) { c.E.readyCard(c.state, c.card, c.controller); c.log('readies Revna.'); } } }] });

  // Sharkling: Accelerate, Assault 4 (Rohtext)
  define('unl-006', { textDe: 'Accelerate. Assault 4.' });

  // Towering Pairofant: Assault. Ist in diesem Zug eine Einheit gestorben, komme ich bereit ins Spiel.
  define('unl-008', { textDe: 'Assault. Ist in diesem Zug eine Einheit gestorben, komme ich bereit ins Spiel.',
    entersReady: state => !!(EE().turnFlag(state, 'died:0') || EE().turnFlag(state, 'died:1')) });

  // Upstage Comedy: Repeat [2]. Mache eine Einheit bereit.
  define('unl-009', { textDe: 'Repeat [2]. Mache eine Einheit bereit.', targets: [unitAny(1, 'Choose a unit (Ready it).')],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.readyCard(c.state, u, c.controller); c.log('readies ' + nm(c, u) + ' ready.'); } } });

  // Vault Breaker: Action. Eine Einheit erhaelt in diesem Zug Assault 2 und Ganking.
  define('unl-010', { textDe: 'Action. Eine Einheit erhält in diesem Zug Assault 2 und Ganking.', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { keywords: ['Assault 2', 'Ganking'], until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' Assault 2 and Ganking (this turn).'); } } });

  // Fresh Beans: Wenn du waehrend eines Showdowns eine Einheit spielst, darfst du dies erschoepfen: ziehe 1.
  define('unl-011', { textDe: 'Wenn du während eines Showdowns eine Einheit spielst, darfst du dies erschöpfen, um 1 Karte zu ziehen.',
    triggers: [{ on: 'played', who: 'you', text: 'Unit played in a showdown: exhaust Fresh Beans to draw?', condition: c => !!c.card && !c.card.exhausted && c.ev.ctype === 'unit' && !!c.state.showdown,
      steps: [c => c.askMay({ key: 'd', prompt: 'Exhaust Fresh Beans and draw 1 card?' }),
        c => { if (c.yes('d') && c.card && !c.card.exhausted) { c.E.exhaust(c.card); c.draw(1); c.log('exhausts Fresh Beans and draws 1 card.'); } }] }] });

  // Lord Broadmane: Ambush. Wenn du mich spielst, erhalten deine anderen Einheiten hier in diesem Zug Assault.
  define('unl-012', { textDe: 'Ambush. Wenn du mich spielst, erhalten deine anderen Einheiten hier in diesem Zug Assault.',
    triggers: [{ on: 'play', text: 'I am played: other friendly units here get Assault this turn.',
      resolve(c) { let n = 0; for (const u of c.E.unitsAtZone(c.state, c.ev.to)) if (u.controller === c.controller && u.id !== c.cardId) { c.E.addMod(u, { keywords: ['Assault'], until: 'endOfTurn' }); n++; }
        if (n) c.log('gives ' + n + ' unit(s) Assault (this turn).'); } }] });

  // Monster Harpoon: Action. 2 Schaden an eine Einheit auf einem Battlefield; kontrollierst du eine verdeckte Karte, stattdessen 4.
  define('unl-014', { textDe: 'Action. 2 Schaden an eine Einheit auf einem Battlefield. Kontrollierst du eine verdeckte Karte, stattdessen 4.', targets: [unitAtBf],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; const fd = c.E.hiddenCards(c.state).some(h => h.controller === c.controller); c.damage(u, fd ? 4 : 2); } });

  // Right of Conquest: Ziehe 1, dann ziehe 1 fuer jedes Battlefield, das du kontrollierst.
  define('unl-015', { textDe: 'Ziehe 1 Karte, dann ziehe 1 Karte für jedes Battlefield, das du kontrollierst.',
    resolve(c) { c.draw(1); const n = c.state.battlefields.filter(b => RB.ally(b.controller, c.controller)).length; if (n) c.draw(n); c.log('draws ' + (1 + n) + ' cards.'); } });

  // Yeti Brawler: Wenn ich erobere und du 3 oder mehr Ueberschussschaden zugewiesen hast, spiele zwei Gold (erschoepft).
  define('unl-018', { textDe: 'Wenn ich erobere und du 3 oder mehr Überschussschaden zugewiesen hast, spiele zwei Gold-Token (erschöpft).',
    triggers: [{ on: 'conquer', who: 'self', text: 'I conquer with 3+ excess damage: two Gold (exhausted).', condition: c => (c.ev.excess || 0) >= 3,
      resolve(c) { c.E.playGold(c.state, c.controller, 2); c.log('plays two Gold (exhausted).'); } }] });

  // Blighted Battleaxe: Equip [1][C], +4 Macht (Rohdaten)
  define('unl-019', { ...RB.EquipFx['unl-019'], textDe: 'Equip [1][C]. +4 Macht.' });

  // Grim Apothecary: Ambush. Wenn du mich spielst, darfst du eine eigene Einheit auf einem Battlefield auf die Hand zurueckgeben.
  define('unl-021', { textDe: 'Ambush. Wenn du mich spielst, darfst du eine eigene Einheit auf einem Battlefield auf die Hand ihres Besitzers zurückgeben.',
    triggers: [{ on: 'play', text: 'I am played: return a friendly unit at a battlefield to hand?',
      targets: [{ key: 'unit', prompt: 'Grim Apothecary: choose a friendly unit at a battlefield to return to hand (optional).', min: 0, max: 1, cand: c => ids(atBf(friendly(c))) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u && atBfZone(u.zone)) { c.E.returnToHand(c.state, u); c.log('returns ' + nm(c, u) + ' to hand.'); } } }] });

  // Jhin, Murderous Artist: Deflect, Ganking. Wenn ich mich bewege, [Add] [1][A].
  define('unl-022', { textDe: 'Deflect. Ganking. Wenn ich mich bewege, füge [1] und [A] hinzu.',
    triggers: [{ on: 'move', who: 'self', text: 'I move: add [1][A].', resolve(c) { c.E.addMana(c.state, c.controller, { energy: 1, any: 1 }); c.log('adds [1] and [A].'); } }] });

  // Katarina, Reckless: Wenn du eine Karte verdeckt legst, mache mich bereit. Wenn du eine Karte verdeckt spielst, 2 Schaden an eine gegnerische Einheit.
  define('unl-023', { textDe: 'Wenn du eine Karte verdeckt legst, mache mich bereit. Wenn du eine Karte von verdeckt spielst, verursache 2 Schaden an eine gegnerische Einheit.',
    triggers: [{ on: 'hide', who: 'you', text: 'You hide a card: Katarina becomes ready.', resolve(c) { if (c.card && c.card.exhausted) { c.E.readyCard(c.state, c.card, c.controller); c.log('readies Katarina.'); } } },
      { on: 'played', who: 'you', text: 'Card played from hidden: 2 damage to an enemy unit.', condition: c => !!c.ev.fromHidden,
        targets: [{ key: 'unit', prompt: 'Choose an enemy unit (2 damage).', min: 1, max: 1, cand: c => ids(enemy(c)) }],
        resolve(c) { const u = c.tc('unit')[0]; if (u) c.damage(u, 2); } }] });

  // Rengar, Unseen: Accelerate, Assault 2, Deflect, Ganking (Rohtext)
  define('unl-024', { textDe: 'Accelerate. Assault 2. Deflect. Ganking.' });

  // Xerath, Freed: [C], Erschoepfen: 3 Schaden an eine Einheit. Nur nutzbar, solange ich auf einem Battlefield bin.
  define('unl-026', { textDe: '[C], Erschöpfen: Verursache 3 Schaden an eine Einheit. Nur nutzbar, solange ich auf einem Battlefield bin.',
    activated: [{ text: '[C], Exhaust: 3 damage to a unit (only while I am at a battlefield).', cost: { exhaust: true, power: 1, domains: ['Fury'] }, condition: c => !!c.card && atBfZone(c.card.zone), targets: [unitAny(1, 'Choose a unit (3 damage).')],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.damage(u, 3); } }] });

  // Inviolus Vox: Wenn ich erobere, erhaelt eine eigene Einheit +8 Macht in diesem Zug.
  define('unl-027', { textDe: 'Wenn ich erobere, erhält eine eigene Einheit in diesem Zug +8 Macht.',
    triggers: [{ on: 'conquer', who: 'self', text: 'I conquer: a friendly unit gets +8 Might this turn.', targets: [friendlyUnit],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: 8, until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' +8 Might (this turn).'); } } }] });

  // Pyke, Dockside Butcher: Hidden, Ganking. Zusatzkosten [C]. Wenn du mich spielst und die Zusatzkosten bezahlt wurden, mache mich bereit und ich erhalte +2 Macht in diesem Zug.
  define('unl-028', { textDe: 'Hidden. Ganking. Du darfst [C] als Zusatzkosten zahlen. Wenn du mich spielst und die Zusatzkosten bezahlt wurden, mache mich bereit und ich erhalte in diesem Zug +2 Macht.',
    extraCost: { power: 1 },
    triggers: [{ on: 'play', text: 'I am played with additional cost: ready and +2 Might.', condition: c => !!(c.ev && c.ev.extra),
      resolve(c) { if (!c.card) return; c.E.readyCard(c.state, c.card, c.controller); c.E.addMod(c.card, { might: 2, until: 'endOfTurn' }); c.log('readies Pyke and gives him +2 Might this turn.'); } }] });

  // Vi, Hotheaded: Deflect. [2][C]: Verdopple meine Macht in diesem Zug.
  define('unl-030', { textDe: 'Deflect. [2][C]: Verdopple meine Macht in diesem Zug.',
    activated: [{ text: '[2][C]: double my Might this turn.', cost: { energy: 2, power: 1, domains: ['Fury'] }, condition: c => !!c.card,
      resolve(c) { if (!c.card) return; const m = c.E.getMight(c.state, c.card); if (m > 0) { c.E.addMod(c.card, { might: m, until: 'endOfTurn' }); c.log('doubles the Might of Vi (+' + m + ').'); } } }] });

})(typeof globalThis !== 'undefined' ? globalThis : this);
