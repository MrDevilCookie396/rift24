(function (root) { const RB = root.RB = root.RB || {};
  // Spiritforged (SFD), Grundlage: Tokens (Gold, Mech, Sand Soldier) und 12 Referenzkarten quer durch die neuen Mechaniken
  // (Equip, Quick-Draw, Weaponmaster, Repeat, Mighty, Legende, Battlefield). Muster fuer die Domaenen-Dateien: docs/CARD_AUTHORING.md.
  // Offene Karten: node tools/todo-cards.js SFD <Fury|Calm|Mind|Body|Chaos|Order|Legend|Battlefield|Multi>
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;   // Engine-Helfer fuer statische Hooks (grants, mightMod, costAura ... bekommen kein ctx)

  // ---- Tokens ----
  // Gold (sfd-t03): Gear-Token. "Kill this, [T]: [Reaction] - [Add] [A]": Mana-Faehigkeit (wirkt sofort, nicht auf der Kette); die Engine nutzt sie beim Bezahlen
  // automatisch als Power-Quelle (cost: exhaust + killSelf). Erzeugen: E.playGold(state, p, n) = "play n Gold gear tokens exhausted".
  define('sfd-t03', { id: 'gold', textDe: 'Töte dieses Gold, Erschöpfen, Reaction: Füge 1 beliebige Power hinzu.',
    activated: [{ text: 'Kill this Gold, Exhaust: +1 Power (any domain).', timing: 'reaction', cost: { exhaust: true, killSelf: true }, mana: { power: 1 } }] });
  // Mech-Token (3 Macht) und Sand-Soldier-Token (2 Macht): in den Rohdaten nicht enthalten, daher hier angelegt (ohne Code).
  C.register({ id: 'mech', name: 'Mech', type: 'token', supertypes: ['Token'], imageUrl: 'https://wiki.leagueoflegends.com/en-us/images/RB_card_SFD-T01.png', domains: [], energy: null, power: null, might: 3, tags: ['Mech'], textDe: 'Mech-Token (3 Macht).' });
  C.register({ id: 'sand_soldier', name: 'Sand Soldier', type: 'token', supertypes: ['Token'], imageUrl: 'https://wiki.leagueoflegends.com/en-us/images/RB_card_SFD-T02.png', domains: [], energy: null, power: null, might: 2, tags: ['Sand Soldier'], textDe: 'Sand-Soldier-Token (2 Macht).' });

  // ---- Equipment (Gear mit [Equip]): Equip-Aktion, Might-Bonus und Quick-Draw kommen aus den Rohdaten/der Engine; nur der Text fehlt ----
  define('sfd-033', { textDe: 'Equip [C]. +1 Macht und Tank für die Einheit.', gives: ['Tank'] });                                      // Doran's Shield
  define('sfd-022', { textDe: 'Quick-Draw. Equip [C]. +2 Macht für die Einheit.' });                           // Long Sword
  define('sfd-178', { textDe: 'Equip: [C], töte eine eigene Einheit. +4 Macht für die Einheit.' });            // Blade of the Ruined King (Equip-Zusatzkosten: Einheit opfern)

  // ---- Weaponmaster (Einheiten; die Engine stellt beim Spielen die Anlege-Frage) ----
  define('sfd-008', { textDe: 'Weaponmaster: when you play me, you may attach a friendly Equipment to me for [A] less, even if it is already attached.' });   // Sentinel Adept
  define('sfd-099', { textDe: 'Weaponmaster: when you play me, you may attach a friendly Equipment to me for [A] less, even if it is already attached.' });   // Veteran Poro

  // ---- Repeat (Zauber; die Engine bietet die Zusatzkosten an und fuehrt den Effekt bei Zahlung ein zweites Mal aus) ----
  // Blood Rush: Action. Repeat [1]. Eine Einheit erhaelt Assault 2 (diesen Zug).
  define('sfd-003', { textDe: 'Action. Repeat [1]. Eine Einheit erhält in diesem Zug Assault 2.', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { keywords: ['Assault 2'], until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' Assault 2 (this turn).'); } } });
  // Piercing Light: Repeat [2][C]. 2 Schaden an eine Einheit auf einem Battlefield, dann 2 Schaden an bis zu eine andere Einheit.
  define('sfd-023', { textDe: 'Repeat [2][C]. 2 Schaden an eine Einheit auf einem Battlefield, dann 2 Schaden an bis zu eine andere Einheit.',
    targets: [unitAtBf, { key: 'other', prompt: 'Choose up to one other unit (2 damage).', min: 0, max: 1, cand: c => ids(c.E.unitsOnBoard(c.state)).filter(id => id !== (c.choices.unit || [])[0]) }],
    resolve(c) { const a = c.tc('unit')[0], b = c.tc('other')[0]; if (a) c.damage(a, 2); if (b && b !== a) c.damage(b, 2); } });

  // ---- Mighty ----
  // Show of Strength: Reaction. Ziehe 1 Karte fuer jede deiner Mighty-Einheiten (5+ Macht).
  define('sfd-106', { textDe: 'Reaction. Ziehe 1 Karte für jede deiner Mighty-Einheiten.', resolve(c) { const n = c.E.mightyUnits(c.state, c.controller).length; if (n) { c.draw(n); c.log('draws ' + n + ' card(s) (Mighty units).'); } } });
  // Fiora, Worthy: Wenn eine deiner Einheiten Mighty wird, darfst du [C] zahlen, um sie bereit zu machen. (Ereignis 'mighty': ev.cardId = die Einheit)
  define('sfd-180', { textDe: 'Wenn eine deiner Einheiten Mighty wird, darfst du [C] bezahlen, um sie bereit zu machen.',
    triggers: [{ on: 'mighty', who: 'you', text: 'Unit becomes Mighty: pay [C] to ready it?',
      steps: [c => { const u = c.E.getCard(c.state, c.ev.cardId); if (u && u.exhausted && c.canPay({ power: 1, domains: ['Order'] })) c.askMay({ key: 'rd', prompt: 'Fiora, Worthy: Pay [C] to ready ' + c.E.cardName(u) + ' ready?' }); },
        c => { const u = c.E.getCard(c.state, c.ev.cardId); if (c.yes('rd') && u && u.exhausted && c.pay({ power: 1, domains: ['Order'] })) { c.E.readyCard(c.state, u, c.controller); c.log('readies ' + c.E.cardName(u) + ' ready.'); } }] }] });

  // ---- Legende: Lucian, Purifier - "Your Equipment each give [Assault]." (statisch: grants; je angelegtem eigenen Equipment einmal Assault)
  define('sfd-183', { textDe: 'Deine Equipment geben jeweils Assault.',
    grants: (state, src, t) => { if (RB.foe(t.controller, src.controller)) return []; const n = EE().equipmentOf(state, t).filter(g => g.controller === src.controller).length; return n ? new Array(n).fill('Assault') : []; } });

  // ---- Battlefield: Marai Spire - "While you control this battlefield, friendly [Repeat] costs cost [1] less." (extraCostAura; die Engine prueft den Kontrolleur des Battlefields)
  define('sfd-211', { textDe: 'Solange du dieses Battlefield kontrollierst, kosten deine [Repeat]-Kosten [1] weniger.',
    extraCostAura: (state, src, p, card, info) => (info.repeat ? { energy: -1 } : null) });
})(typeof globalThis !== 'undefined' ? globalThis : this);
