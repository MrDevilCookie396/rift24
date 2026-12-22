(function (root) { const RB = root.RB = root.RB || {};
  // Vendetta (VEN), Grundlage: 12 Beweis-Karten quer durch die neuen Mechaniken [Empower]/[Empowered] (Kostenarten Energie/Power/Abwurf/Erschoepfen, Runen-Ermaessigung,
  // Empowered-Might/-Schluesselwoerter, Ereignis "becomes Empowered", Deathknell nur wenn Empowered, Legende "when you Empower something"), [Flow] und [Burn N].
  // Regeln: docs/RULES_VEN.md, Anleitung: docs/CARD_AUTHORING.md ("Vendetta"). [Empower]-Kosten und "[Empowered][>] I have +N [S] / [Keywords]" werden aus dem Kartentext gelesen (cards.js).
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;   // Engine-Helfer fuer statische Hooks (mightMod, costAura ... bekommen kein ctx)
  const gearAny = { key: 'gear', prompt: 'Choose a gear.', min: 1, max: 1, cand: c => c.E.gearOnBoard(c.state).map(g => g.id) };

  // ---- [Empower] mit Energie/Power/Abwurf, +Macht / Schluesselwoerter wenn Empowered (alles aus dem Text gelesen) ----
  define('ven-007', { textDe: 'Empower – Wirf 1 Karte ab. Empowered: Ich habe +1 Macht.' });                                               // Punching Poro (Abwurf-Kosten)
  define('ven-014', { textDe: 'Empower [2][C]. Empowered: Ich habe Assault 3.' });                                                            // Shadow Fiend (Energie + Power)
  define('ven-001', { textDe: 'Empower [5]; diese Fähigkeit kostet [3] weniger, wenn du 4 oder weniger Runen kontrollierst. Empowered: Ich habe Deflect und Assault 2.' });   // Baccai Sandspinner (Runen-Ermaessigung)
  // Rage Amplifier: Deine Einheiten haben +1 Macht; ist das Gear Empowered, stattdessen +2.
  define('ven-018', { textDe: 'Empower [6][C]. Deine Einheiten haben +1 Macht. Wenn ich Empowered bin, stattdessen +2.',
    mightMod: (state, src, t) => (src.zone === 'base' && !src.attachedTo && t.controller === src.controller && EE().isUnit(t) ? (EE().isEmpowered(src) ? 2 : 1) : 0) });
  // Apprentice Mage: Wenn ich Empowered werde, Predict 2.
  define('ven-047', { textDe: 'Empower [2]. Wenn ich Empowered werde: Predict 2. Empowered: Ich habe +1 Macht.',
    triggers: [{ on: 'empowered', text: 'I become Empowered: Predict 2.', steps: H.predictSteps(2, 'p') }] });
  // Guttural Roar: Gib einer Einheit +2 Macht in diesem Zug; ist sie Empowered, stattdessen +4.
  define('ven-072', { textDe: 'Aktion. Eine Einheit erhält +2 Macht in diesem Zug; ist sie Empowered, stattdessen +4.', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; const n = c.E.isEmpowered(u) ? 4 : 2; c.E.addMod(u, { might: n, until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' +' + n + ' Might (this turn).'); } });
  // Noxian Emissary: Empowered, Deathknell: Spiele zwei 1-Macht-Recruit-Token in deine Basis (nur wenn ich beim Sterben Empowered war).
  define('ven-128', { textDe: 'Empower [1][C]. Empowered, Deathknell: Spiele zwei Recruit-Token (1 Macht) in deine Basis.',
    triggers: [{ on: 'death', deathknell: true, text: 'I die Empowered: two Recruit tokens to base.', condition: c => (c.ev.empowered || 0) > 0,
      resolve(c) { for (let i = 0; i < 2; i++) c.E.createToken(c.state, c.controller, 'recruit', 'base', { played: true }); } }] });
  // Questionable Tome: Empower – [T]. Entempowere dies, [1], [T]: Ziehe 1.
  define('ven-054', { textDe: 'Empower – Erschöpfen. Entempowere dies, [1], Erschöpfen: Ziehe 1 Karte.',
    activated: [{ text: 'Disempower this, [1], Exhaust: Draw 1.', cost: { energy: 1, exhaust: true, disempower: true }, resolve(c) { c.draw(1); } }] });
  // Mel, Soul's Reflection (Legende): Wenn du etwas anderes empowerst, empowere mich. Entempowere mich, [T]: Eine Einheit auf einem Battlefield erhaelt -2 Macht in diesem Zug.
  define('ven-151', { textDe: 'Wenn du etwas anderes empowerst, empowere mich. Entempowere mich, Erschöpfen: Eine Einheit auf einem Battlefield erhält -2 Macht in diesem Zug.',
    triggers: [{ on: 'empowered', who: 'you', text: 'You Empower something else: Mel becomes Empowered.', condition: c => !!c.card && c.ev.cardId !== c.card.id, resolve(c) { if (c.card) c.E.empower(c.state, c.card, c.controller); } }],
    activated: [{ text: 'Disempower me, Exhaust: a unit gets -2 Might this turn.', cost: { exhaust: true, disempower: true }, targets: [unitAtBf],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: -2, until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' -2 Might (this turn).'); } } }] });

  // ---- [Flow]: Spielen aus dem Trash zu den Flow-Kosten, danach verbannt (def.flow wird aus dem Text gelesen und zu altCost) ----
  define('ven-003', { textDe: 'Töte ein Gear. Flow [4][C] (aus dem Trash spielbar, danach verbannt).', targets: [gearAny],   // Brittle Steel
    resolve(c) { const g = c.tc('gear')[0]; if (g) { c.log('kills ' + c.E.cardName(g) + '.'); c.E.kill(c.state, g); } } });

  // ---- [Burn N] ----
  // Blade Twirler: Das erste Mal pro Zug, wenn ich mich bewege: Waehle einen Spieler. Er burnt 1 (legt die oberste Karte seines Decks in den Trash).
  define('ven-002', { textDe: 'Das erste Mal pro Zug, wenn ich mich bewege: Wähle einen Spieler. Er burnt 1.',
    triggers: [{ on: 'move', oncePerTurn: true, text: 'I move (first time): a player of your choice Burns 1.',
      steps: [c => c.askOption({ key: 'pl', prompt: 'Blade Twirler: which player Burns 1?', options: c.E.playerChoices(c.state, c.controller) }), c => { const p = (c.controller + (c.mem.pl || 0)) % c.state.players.length; c.E.burn(c.state, p, 1); }] }] });
  // Shadow Temple (Battlefield): Wenn du hier haeltst, burne 3.
  define('ven-165', { textDe: 'Wenn du hier hältst: Burne 3.', triggers: [{ on: 'hold', text: 'You hold here: Burn 3.', here: true, resolve(c) { c.E.burn(c.state, c.controller, 3); } }] });

  // ---- Token: Shadow Clone (0 Macht; Core Rules 142.4.b/143.2.b: 0 Macht ohne Schaden stirbt nicht) ----
  // "When I attack, you may banish a unit from your trash. If you do, give me [Assault 4] this turn."
  if (!defs.shadow_clone) C.register({ id: 'shadow_clone', name: 'Shadow Clone', type: 'token', supertypes: ['Token'], imageUrl: 'https://wiki.leagueoflegends.com/en-us/images/RB_card_VEN-T05.png', domains: [], energy: null, power: null, might: 0, tags: ['Shadow Clone', 'Ionia'], keywords: {},
    textDe: 'Shadow-Clone-Token (0 Macht). Wenn ich angreife, darfst du eine Einheit aus deinem Trash verbannen. Wenn du das tust, erhalte ich in diesem Zug Assault 4.',
    triggers: [{ on: 'attack', who: 'self', text: 'I attack: banish a unit from your trash for Assault 4?', condition: c => !!c.card && c.me.trash.some(x => defs[x.defId].type === 'unit'),
      steps: [c => c.askCards({ key: 'u', prompt: 'Shadow Clone: banish a unit from your trash (I get Assault 4)? No selection = no.', min: 0, max: 1, candidates: c.me.trash.filter(x => defs[x.defId].type === 'unit').map(x => x.id), cards: c.me.trash.filter(x => defs[x.defId].type === 'unit').map(x => ({ id: x.id, defId: x.defId })) }),
        c => { const x = c.E.getCard(c.state, (c.mem.u || [])[0]); if (x && x.zone === 'trash' && c.card && c.E.banish(c.state, x)) { c.E.addMod(c.card, { keywords: ['Assault 4'], until: 'endOfTurn' }); c.log('banishes ' + c.E.cardName(x) + ' and gains Assault 4 this turn.'); } }] }] });

})(typeof window !== 'undefined' ? window : globalThis);
