(function (root) { const RB = root.RB = root.RB || {};
  // Vendetta (VEN), Gruppe mind. Jede Karte mit RB.Cards.define('ven-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md ("Vendetta") und docs/AGENT_BRIEF_CARDS.md.
  // [Empower]-Kosten, [Flow]-Kosten und "[Empowered][>] I have +N [S] / [Keywords]" liest cards.js aus dem Kartentext; die Beweis-Karten stehen in cards.ven.core.js.
  // Offene Karten: node tools/todo-cards.js VEN <Gruppe>   (Engine-Wuensche: test/requests/ven.mind.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;   // Engine-Helfer fuer statische Hooks (grants, mightMod, costAura ... bekommen kein ctx)
  const isT = (t, x) => defs[x.defId].type === t;
  const myGear = c => c.E.gearOnBoard(c.state).filter(g => g.controller === c.controller);
  const hasEmpowered = (E, state, p) => E.permanents(state).some(x => x.controller === p && E.isEmpowered(x)) || E.isEmpowered(state.players[p].legend);

  define('ven-048', { textDe: 'Wenn du mich spielst, ziehe 1 Karte.',                                                                         // Cloud Drake
    triggers: [{ on: 'play', text: 'I am played: Draw 1.', resolve(c) { c.draw(1); } }] });
  define('ven-049', { textDe: 'Ziehe 1 Karte. Flow [2] (aus dem Trash spielbar, danach verbannt).', resolve(c) { c.draw(1); } });            // Dredge Up
  define('ven-050', { textDe: 'Empower [12]; kostet [1] weniger je Rune, die du kontrollierst. Empowered: Ich habe Deflect und Shield 3.' });  // Grumpy Rockbear
  define('ven-051', { textDe: 'Spiele einen Mech-Token (3 Macht). Flow [2][C] (aus dem Trash spielbar, danach verbannt).',                   // Iterative Design
    resolve(c) { c.E.createToken(c.state, c.controller, 'mech', 'base', { played: true }); c.log('plays a Mech token.'); } });
  // Mesmerize: Reaction. "Choose one": Eine freundliche Einheit zurueck auf die Hand ODER eine gegnerische Einheit -2 Macht (diesen Zug).
  define('ven-052', { textDe: 'Reaction. Wähle eins: Eine eigene Einheit auf die Hand zurück; oder eine gegnerische Einheit erhält -2 Macht in diesem Zug.',
    modes: [
      { text: 'Return a friendly unit to hand', targets: [{ key: 'own', prompt: 'Mesmerize: choose a friendly unit (return to hand).', min: 1, max: 1, cand: c => ids(friendly(c)) }],
        resolve(c) { const u = c.tc('own')[0]; if (!u) return; c.log('returns ' + c.E.cardName(u) + ' back to hand.'); c.E.returnToHand(c.state, u); } },
      { text: 'An enemy unit gets -2 Might this turn', targets: [{ key: 'foe', prompt: 'Mesmerize: choose an enemy unit (-2 Might).', min: 1, max: 1, cand: c => ids(enemy(c)) }],
        resolve(c) { const u = c.tc('foe')[0]; if (!u) return; c.E.addMod(u, { might: -2, until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' -2 Might (this turn).'); } }] });
  define('ven-055', { textDe: 'Empower [3]. Empowered: Deine Zauber kosten [1][A] weniger, mindestens [1].',                                    // Applied Researchers
    costAura: (state, src, p, card) => (src.controller === p && src.zone !== 'hand' && EE().isEmpowered(src) && isT('spell', card) ? { energy: -1, any: -1, min: 1 } : null) });
  define('ven-056', { textDe: 'Reaction. Predict 5, dann ziehe 2 Karten.',                                                                   // Clairvoyance
    steps: H.predictSteps(5, 'p').concat([c => { c.draw(2); }]) });
  define('ven-057', { textDe: 'Empower [3]. Empowered: Wenn ich mich bewege, ziehe 1 Karte.',                                                // Covert Informant
    triggers: [{ on: 'move', text: 'I move (Empowered): Draw 1.', condition: c => !!c.card && c.E.isEmpowered(c.card), resolve(c) { c.draw(1); } }] });
  define('ven-058', { textDe: 'Kommt erschöpft ins Spiel. Wenn du mich spielst und 3 oder mehr andere Gear kontrollierst, ziehe 1 Karte.',   // Patched Porobot
    entersExhausted: true, alsoGear: true,   // offiziell Unit - Gear (Doppeltyp)
    triggers: [{ on: 'play', text: 'I am played (3+ other gear): Draw 1.', condition: c => myGear(c).filter(g => g.id !== c.src.id).length >= 3, resolve(c) { c.draw(1); } }] });
  define('ven-059', { textDe: 'Aktion. Kostet [2] weniger, wenn du etwas Empowered kontrollierst. 4 Schaden an eine Einheit auf einem Battlefield.',   // Shock Blast
    costMod: c => (hasEmpowered(c.E, c.state, c.controller) ? { energy: -2 } : null), targets: [unitAtBf],
    resolve(c) { const u = c.tc('unit')[0]; if (u) c.damage(u, 4); } });
  define('ven-060', { textDe: 'Wirf ein Gear ab, [1], Erschöpfen: 4 Schaden an eine Einheit auf einem Battlefield.',                          // Sky Crusier
    activated: [{ text: 'Discard a gear, [1], Exhaust: 4 damage to a unit at a battlefield.', cost: { exhaust: true, energy: 1 },
      targets: [{ key: 'dis', prompt: 'Discard a gear.', cost: true, costAction: 'discard', min: 1, max: 1, cand: c => ids(c.me.hand.filter(x => isT('gear', x))) }, unitAtBf],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.damage(u, 4); } }] });
  define('ven-062', { textDe: 'Kommt erschöpft ins Spiel. Erschöpfen: Empowere ein anderes Gear.',                                              // Hextech Formula
    entersExhausted: true,
    activated: [{ text: 'Exhaust: Empower another gear.', cost: { exhaust: true },
      targets: [{ key: 'gear', prompt: 'Choose another gear (it becomes Empowered).', min: 1, max: 1, cand: c => ids(c.E.gearOnBoard(c.state).filter(g => g.id !== c.src.id)) }],
      resolve(c) { const g = c.tc('gear')[0]; if (g && c.E.empower(c.state, g, c.controller)) c.log('empowers ' + c.E.cardName(g) + '.'); } }] });
  define('ven-063', { textDe: 'Einmal pro Zug: Wenn hier eine gegnerische Einheit stirbt, kanalisiere 1 Rune erschöpft.',                          // Nasus
    triggers: [{ on: 'death', who: 'any', here: true, oncePerTurn: true, text: 'Enemy unit dies here: channel 1 Rune exhausted.',
      condition: c => c.ev.ctype === 'unit' && c.ev.cardId !== c.src.id && (c.E.getCard(c.state, c.ev.cardId) || {}).controller !== c.controller,
      resolve(c) { c.E.channel(c.state, c.controller, 1, true); c.log('channels 1 Rune exhausted.'); } }] });
  define('ven-064', { textDe: 'Ich kostet [1] weniger für jedes Gear, das du kontrollierst. Deflect.',                                          // Plaza Guardian
    costMod: c => { const n = myGear(c).length; return n ? { energy: -n } : null; } });
  define('ven-065', { textDe: 'Vision. Wenn ich erobere und du diesen Zug eine Nicht-Token-Einheit, ein Nicht-Token-Gear und einen Zauber gespielt hast, punkte 1.',   // Swain
    triggers: [{ on: 'conquer', who: 'self', text: 'I conquer (unit, gear and spell played): 1 point.',
      condition: c => { const pb = c.me.playedBy || {}; return pb.unit > 0 && pb.gear > 0 && pb.spell > 0; },
      resolve(c) { c.E.addPoints(c.state, c.controller, 1, 'Swain, Visionary'); } }] });
  define('ven-066', { textDe: 'Hidden. Verbanne eine Einheit, dann spielt ihr Besitzer sie am selben Ort und ignoriert ihre Kosten.',            // Temporal Breach
    targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; const loc = u.zone, owner = u.owner, name = c.E.cardName(u);
      c.E.banish(c.state, u); c.log('banishes ' + name + '.');
      if (!u.token && c.playFree(u, { to: loc, ignoreEnergy: true, ignorePower: true, player: owner })) c.log(name + ' is played again immediately.'); } });
  // Jayce: Wenn du mich oder das erste Nicht-Token-Gear des Zuges spielst, darfst du etwas (ausser mir) Erschoepftes bereit machen.
  const jayceCands = c => c.E.permanents(c.state).concat([c.me.legend]).filter(x => x && x.controller === c.controller && x.exhausted && x.id !== c.src.id).map(x => x.id);
  const jayceAsk = c => c.askCards({ key: 'rd', prompt: 'Jayce: ready up to 1 exhausted card (not Jayce)?', candidates: jayceCands(c), min: 0, max: 1 });
  const jayceReady = c => { const x = c.E.getCard(c.state, (c.mem.rd || [])[0]) || (c.me.legend.id === (c.mem.rd || [])[0] ? c.me.legend : null);
    if (x && x.exhausted) { c.E.readyCard(c.state, x, c.controller); c.log('readies ' + c.E.cardName(x) + ' ready.'); } };
  define('ven-068', { textDe: 'Wenn du mich oder zum ersten Mal pro Zug ein Nicht-Token-Gear spielst, darfst du etwas Erschöpftes (außer mir) bereit machen.',   // Jayce, Brilliant Inventor
    triggers: [
      { on: 'play', text: 'I am played: ready something exhausted?', condition: c => jayceCands(c).length > 0, steps: [jayceAsk, jayceReady] },
      { on: 'played', who: 'you', text: 'First gear this turn: ready something exhausted?', condition: c => c.ev.ctype === 'gear' && (c.me.playedBy || {}).gear === 1 && jayceCands(c).length > 0, steps: [jayceAsk, jayceReady] }] });


  // ---- Engine-Abschluss: Restkarten (Mind) ----
  // Otterpus: Wuerde ein Spieler in seinem ersten oder zweiten Zug durch Erobern/Halten 1 Punkt erzielen, zieht er stattdessen 1 Karte.
  define('ven-053', { textDe: 'Würde ein Spieler in seinem ersten oder zweiten Zug durch Erobern oder Halten 1 Punkt erzielen, zieht er stattdessen 1 Karte.',
    replaceScore: (state, src, p) => ((src.zone === 'base' || /^bf/.test(src.zone)) && (state.players[p].turnCount || 0) <= 2 ? 'draw' : null) });
  // Decree of Insight: Reaction. Ignoriere Deflect beim Bezahlen. Eine gegnerische Body-Einheit erhaelt -5 Macht in diesem Zug.
  define('ven-061', { textDe: 'Reaction. Ignoriere Deflect, während du diesen Zauber bezahlst. Eine gegnerische Body-Einheit erhält -5 Macht in diesem Zug.', ignoreDeflect: true,
    targets: [{ key: 'unit', prompt: 'Choose an enemy Body unit (-5 Might).', min: 1, max: 1, cand: c => ids(enemy(c).filter(u => defs[u.defId].domains.indexOf('Body') >= 0)) }],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: -5, until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' -5 Might (this turn).'); } } });
  // Bottled Constellation: Zu Beginn deiner Main Phase darfst du 3 andere eigene Einheiten und/oder Gear toeten, um 1 Punkt zu erzielen.
  define('ven-067', { textDe: 'Zu Beginn deiner Main Phase darfst du 3 andere eigene Einheiten und/oder Gear töten, um 1 Punkt zu erzielen.',
    triggers: [{ on: 'startOfMain', who: 'you', text: 'Start of Main Phase: kill 3 other friendly units/gear for 1 point?',
      condition: c => !!c.card && c.E.permanents(c.state).filter(x => x.controller === c.controller && x.id !== c.card.id).length >= 3,
      steps: [c => c.askMay({ key: 'k', prompt: 'Bottled Constellation: kill 3 other friendly units and/or gear to score 1 point?' }),
        c => { if (!c.yes('k') || !c.card) return; c.askCards({ key: 'v', prompt: 'Bottled Constellation: choose 3 other friendly units and/or gear to kill.', min: 3, max: 3,
          candidates: c.E.permanents(c.state).filter(x => x.controller === c.controller && x.id !== c.card.id).map(x => x.id) }); },
        c => { const v = c.mem.v || []; if (v.length < 3) return; for (const id of v) { const x = c.E.getCard(c.state, id); if (x) c.E.kill(c.state, x); } c.E.addPoints(c.state, c.controller, 1, 'Bottled Constellation'); }] }] });
  // Mel, Newly Awakened: Beim Spielen ziehe 1. Empowered: Deine Zauber und Faehigkeiten koennen nicht gekontert werden; gibt ein Zauber/eine Faehigkeit von dir einer gewaehlten Einheit -Macht, dann zusaetzlich -1.
  define('ven-069', { textDe: 'Wenn du mich spielst, ziehe 1. Empower [3]. Empowered: Deine Zauber und Fähigkeiten können nicht gekontert werden. Gibt ein Zauber oder eine Fähigkeit von dir einer Einheit, die er wählt, -Macht, dann zusätzlich -1 Macht.',
    cantBeCountered: (state, src, it) => EE().isEmpowered(src) && it.controller === src.controller && (src.zone === 'base' || /^bf/.test(src.zone)),
    mightPenaltyBonus: (state, src, o) => (EE().isEmpowered(src) && o.controller === src.controller && (src.zone === 'base' || /^bf/.test(src.zone)) ? 1 : 0),
    triggers: [{ on: 'play', text: 'I am played: Draw 1.', resolve(c) { c.draw(1); } }] });

})(typeof globalThis !== 'undefined' ? globalThis : this);
