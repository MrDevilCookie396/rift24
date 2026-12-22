(function (root) { const RB = root.RB = root.RB || {};
  // Radiance (RAD), Grundlage: 12 Beweis-Karten fuer [Deploy] (Gear an Battlefields, Bomb-Token), [Disarm N], [Show Off] und "Choose one" / "Choose a battlefield".
  // Regeln: docs/RULES_RAD.md, Anleitung: docs/CARD_AUTHORING.md ("Radiance"). [Deploy]/[Disarm]/[Show Off]-Zeilen liest cards.js aus dem Kartentext.
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { ids, friendlyUnit, unitAtBf } = H;
  const EE = () => RB.Engine._.E;   // Engine-Helfer fuer statische Hooks (grants ... bekommen kein ctx)
  const nm = (c, u) => c.E.cardName(u);
  const atMyBf = (src, t) => /^bf/.test(src.zone) && t.zone === src.zone;
  const isBomb = g => RB.Engine._.E.cardTags(null, g).indexOf('Bomb') >= 0;

  // ---- Token: Bomb (Gear mit [Deploy]). "When it dies, deal 2 to an enemy there and kill your other Bombs there." (Reminder-Text von rad-001)
  if (!defs.bomb) C.register({ id: 'bomb', name: 'Bomb', type: 'gear', supertypes: ['Token'], imageUrl: 'https://wiki.leagueoflegends.com/en-us/images/RB_card_RAD-T02.png', domains: [], energy: null, power: null, might: null, tags: ['Bomb'], keywords: { Deploy: true },
    textDe: 'Bomb-Token (Gear, [Deploy]). Wenn ich sterbe, füge einer gegnerischen Einheit hier 2 Schaden zu und töte deine anderen Bomben hier.',
    triggers: [{ on: 'death', who: 'self', text: 'Bomb dies: 2 damage to an enemy unit here, kill your other Bombs here.',
      targets: [{ key: 'foe', prompt: 'Bomb: choose an enemy unit here (2 damage).', min: 1, max: 1, cand: c => ids(c.E.unitsAtZone(c.state, c.ev.zone).filter(u => RB.foe(u.controller, c.controller))) }],
      resolve(c) { const u = c.tc('foe')[0]; if (u) c.damage(u, 2);
        for (const g of c.E.gearAtZone(c.state, c.ev.zone)) if (g.controller === c.controller && g.id !== c.cardId && isBomb(g)) c.E.kill(c.state, g); } }] });

  // ---- [Deploy]: Gear nur an einem Battlefield; "when an opponent holds here, kill this" macht die Engine ----
  // Banner of Conquest: Eigene Einheiten hier haben [Assault].
  define('rad-002', { textDe: 'Deploy. Eigene Einheiten hier haben Assault.',
    grants: (state, src, t) => (EE().isUnit(t) && RB.ally(t.controller, src.controller) && atMyBf(src, t) ? ['Assault'] : null) });
  // Blossoming Dreamroot: Wenn du hier einen Kampf gewinnst, ziehe 1.
  define('rad-024', { textDe: 'Deploy. Wenn du hier einen Kampf gewinnst, ziehe 1 Karte.',
    triggers: [{ on: 'combatWon', who: 'you', here: true, text: 'Combat won here: Draw 1.', resolve(c) { c.draw(1); c.log('draws 1 card.'); } }] });
  // Pillaged Armory: Wenn du dies spielst oder hier eroberst, Buff eine eigene Einheit.
  const buffOne = { key: 'unit', prompt: 'Pillaged Armory: choose a friendly unit (Buff).', min: 1, max: 1, cand: c => ids(c.E.unitsOnBoard(c.state).filter(u => u.controller === c.controller)) };
  const buffRes = c => { const u = c.tc('unit')[0]; if (u) { c.E.buffCard(c.state, u, c.controller); c.log('gives ' + nm(c, u) + ' a buff.'); } };
  define('rad-073', { textDe: 'Deploy. Wenn du dies spielst oder hier eroberst, gib einer eigenen Einheit einen Buff.',
    triggers: [{ on: 'play', text: 'Played: a friendly unit gets a Buff.', targets: [buffOne], resolve: buffRes },
      { on: 'conquer', who: 'you', here: true, text: 'Conquered here: a friendly unit gets a Buff.', targets: [buffOne], resolve: buffRes }] });
  // Amateur Demolitionist: Wenn du mich spielst, spiele einen Bomb-Token an ein Battlefield.
  define('rad-001', { textDe: 'Wenn du mich spielst, spiele einen Bomb-Gear-Token an ein Battlefield.',
    triggers: [{ on: 'play', text: 'Played: Bomb token to a battlefield.', targets: [H.pickBf({ prompt: 'Amateur Demolitionist: at which battlefield does the Bomb go?', verb: 'Bomb at' })],
      steps: [
        c => { const bf = c.bfPick('bf'); if (bf && c.E.createToken(c.state, c.controller, 'bomb', bf, { played: true, ready: true })) c.log('plays a Bomb token to ' + c.E.bfName(c.state, bf) + '.'); }] }] });
  // Explosimian: Wenn ich halte, spiele drei Bomb-Token an ein einzelnes Battlefield.
  define('rad-094', { textDe: 'Wenn ich halte, spiele drei Bomb-Gear-Token an ein einzelnes Battlefield.',
    triggers: [{ on: 'hold', text: 'Held: three Bomb tokens to a battlefield.', targets: [H.pickBf({ prompt: 'Explosimian: at which battlefield do the three Bombs go?', verb: 'Three Bombs at' })],
      steps: [
        c => { const bf = c.bfPick('bf'); if (!bf) return; for (let i = 0; i < 3; i++) c.E.createToken(c.state, c.controller, 'bomb', bf, { played: true, ready: true }); c.log('plays three Bomb tokens to ' + c.E.bfName(c.state, bf) + '.'); }] }] });

  // ---- [Disarm N]: eingebauter Angriffs-Trigger (Engine); Kartentext genuegt ----
  define('rad-054', { textDe: 'Disarm.' });                                                       // Trinket Peddler
  define('rad-050', { textDe: 'Wenn du mich spielst: Predict 2. Disarm 2.',                          // Mysterious Chronomancer
    triggers: [{ on: 'play', text: 'Played: Predict 2.', steps: H.predictSteps(2, 'p') }] });

  // ---- [Show Off] (Zusatzwahl beim Spielen, Werte werden festgehalten: c.showed()) ----
  // Incorrigible Construct: Show Off einen Mech; ich komme bereit ins Spiel, wenn du etwas gezeigt hast.
  define('rad-011', { textDe: 'Show Off: ein Mech. Ich komme bereit ins Spiel, wenn du etwas gezeigt hast.', entersReady: (state, p, card) => !!(card.showed && card.showed.length) });
  // Rousing Display: Show Off eine Karte mit Energiekosten 7+. Spiele zwei Recruit-Token in deine Basis; hast du gezeigt, stattdessen vier.
  define('rad-127', { type: 'spell', textDe: 'Aktion. Show Off: Karte mit Energiekosten 7 oder mehr. Spiele zwei Recruit-Token (1 Macht) in deine Basis; wenn du etwas gezeigt hast, stattdessen vier.',
    resolve(c) { const n = c.showed().length ? 4 : 2; for (let i = 0; i < n; i++) c.E.createToken(c.state, c.controller, 'recruit', 'base', { played: true }); c.log('plays ' + n + ' Recruit token(s) to base.'); } });
  // Primordial Roar: Show Off eine Einheit. Hast du eine gezeigt, verursache einer Einheit Schaden in Hoehe ihrer (festgehaltenen) Macht.
  define('rad-082', { textDe: 'Show Off: eine Einheit. Wenn du eine Einheit gezeigt hast, füge einer Einheit Schaden in Höhe der Macht der gezeigten Einheit zu.',
    targets: [H.unitAny(1, 'Primordial Roar: choose a unit (damage = Might of the revealed unit).')],
    resolve(c) { const sh = c.showed()[0], u = c.tc('unit')[0]; if (!sh || !u) return; c.damage(u, Math.max(0, sh.might)); c.log('deals ' + nm(c, u) + ' ' + Math.max(0, sh.might) + ' damage (Show Off).'); } });

  // ---- "Choose one" (Modi) und Token ----
  // Lost to the Sands: Waehle eines: 4 Schaden an eine Einheit auf einem Battlefield / toete ein Gear.
  define('rad-013', { textDe: 'Aktion. Wähle eines: 4 Schaden an eine Einheit auf einem Battlefield; oder töte ein Gear.',
    modes: [{ text: '4 damage to a unit at a battlefield', targets: [unitAtBf], resolve(c) { const u = c.tc('unit')[0]; if (u) c.damage(u, 4); } },
      { text: 'Kill a gear', targets: [{ key: 'gear', prompt: 'Choose a gear (kill).', min: 1, max: 1, cand: c => ids(c.E.gearOnBoard(c.state)) }], resolve(c) { const g = c.tc('gear')[0]; if (g) { c.E.kill(c.state, g); c.log('kills ' + nm(c, g) + '.'); } } }] });
  // Antagonistic Apparatus: Ich komme bereit ins Spiel. Wenn du mich spielst, spiele einen bereiten 3-Macht-Mech-Token hierher.
  define('rad-009', { textDe: 'Ich komme bereit ins Spiel. Wenn du mich spielst, spiele einen bereiten 3-Macht-Mech-Token an meinen Ort.', entersReady: () => true,
    triggers: [{ on: 'play', text: 'Played: ready Mech token here.', resolve(c) { const loc = c.card ? c.card.zone : 'base'; c.E.createToken(c.state, c.controller, 'mech', loc, { played: true, ready: true }); c.log('plays a ready Mech token.'); } }] });

})(typeof globalThis !== 'undefined' ? globalThis : this);
