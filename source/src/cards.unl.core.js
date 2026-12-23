(function (root) { const RB = root.RB = root.RB || {};
  // Unleashed (UNL), Grundlage: Tokens (Bird, Reflection), Token-Battlefields (Brush, Baron Pit) und 12 Beweis-Karten quer durch die neuen Mechaniken
  // (XP/Level, Hunt, Ambush, Backline, Predict, Token, Kopie-Token, Token-Battlefield, Equip mit XP-Kosten). Regeln: docs/RULES_UNL.md, Anleitung: docs/CARD_AUTHORING.md ("Unleashed").
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;   // Engine-Helfer fuer statische Hooks (grants, mightMod, costAura ... bekommen kein ctx)
  const TAGS4 = ['Bird', 'Cat', 'Dog', 'Poro'];
  const hasTag = (c, tags) => EE().cardTags(null, c).some(t => tags.indexOf(t) >= 0);

  // ---- Tokens ----
  define('unl-t02', { id: 'bird', textDe: 'Bird-Token (1 Macht), Deflect.' });
  define('unl-t06', { id: 'reflection', textDe: 'Reflection-Token: wird beim Spielen zur Kopie einer Einheit (ohne deren Spielen-Effekte).' });
  // Brush (Token-Battlefield): Bird, Cat, Dog, Poro und Ivern-Einheiten hier +1 Macht. Wenn du hier punktest, darfst du es durch das ersetzte Battlefield zurueck-ersetzen.
  const brushSwap = on => ({ on, who: 'you', here: true, text: 'You score here: swap Brush with the replaced battlefield?',
    steps: [c => c.askMay({ key: 'sw', prompt: 'Swap Brush back with the replaced battlefield?' }), c => { if (c.yes('sw') && c.E.swapBackBattlefield(c.state, c.ev.bf)) c.log('swaps Brush back.'); }] });
  define('unl-t03', { id: 'brush', textDe: 'Bird-, Cat-, Dog-, Poro- und Ivern-Einheiten hier haben +1 Macht. Wenn du hier punktest, darfst du Brush durch das ersetzte Battlefield tauschen.',
    mightMod: (state, src, t) => (t.zone === src.zone && t.controller !== undefined && EE().isUnit(t) && EE().cardTags(state, t).some(x => TAGS4.concat('Ivern').indexOf(x) >= 0) ? 1 : 0),
    triggers: [brushSwap('conquer'), brushSwap('hold')] });
  define('unl-t01', { id: 'baron_pit', textDe: 'Einheiten können von überall hierher ziehen.', moveHereFromAnywhere: true });

  // ---- Beweis-Karten ----
  // Scorchclaw: Hunt 2. Level 3: +1 Macht und ich komme bereit ins Spiel.
  define('unl-016', { textDe: 'Hunt 2. Level 3: +1 Macht und ich komme bereit ins Spiel.',
    mightMod: (state, src, t) => (t === src && H.hasLevel(state, src, 3) ? 1 : 0),
    entersReady: (state, p) => EE().hasLevel(state, p, 3) });
  // Herald of Spring: Hunt. Wenn du mich spielst, erhalte 2 XP.
  define('unl-034', { textDe: 'Hunt. Wenn du mich spielst, erhalte 2 XP.',
    triggers: [{ on: 'play', text: 'I am played: 2 XP.', resolve(c) { c.E.gainXP(c.state, c.controller, 2, 'Herald of Spring'); } }] });
  // Inferna: Ambush, Assault 2 (reine Schluesselwoerter)
  define('unl-002', { textDe: 'Ambush (als Reaction auf ein Battlefield mit eigenen Einheiten). Assault 2.' });
  // Enthusiastic Promoter: Backline. Wenn ich halte, buffe alle Einheiten hier.
  define('unl-043', { textDe: 'Backline. Wenn ich halte, bekommen alle Einheiten hier einen Buff.',
    triggers: [{ on: 'hold', who: 'self', text: 'I hold: Buff all units here.', condition: c => !!c.card,
      resolve(c) { if (!c.card) return; for (const u of c.E.unitsAtZone(c.state, c.card.zone)) c.E.buffCard(c.state, u, c.controller); c.log('buffs all units at ' + c.E.bfName(c.state, c.card.zone) + '.'); } }] });
  // Dramatic Visionary: Deathknell: Predict 2.
  define('unl-062', { textDe: 'Deathknell: Predict 2.',
    triggers: [{ on: 'death', deathknell: true, text: 'I die: Predict 2.', steps: H.predictSteps(2, 'p') }] });
  // Eclipse: Reaction. Eine Einheit erhaelt -4 Macht in diesem Zug. Predict.
  define('unl-063', { textDe: 'Reaction. Eine Einheit erhält -4 Macht in diesem Zug. Predict.', targets: [unitAny(1)],
    steps: [c => { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: -4, until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' -4 Might (this turn).'); } }].concat(H.predictSteps(1, 'p')) });
  // Crowd Favorite: Hunt. Gib 2 XP aus: buffe mich.
  define('unl-102', { textDe: 'Hunt. Gib 2 XP aus: Buffe mich.',
    activated: [{ text: 'Spend 2 XP: Buff me.', cost: { xp: 2 }, condition: c => !!c.card && !c.card.buffed, resolve(c) { if (c.card && c.E.buffCard(c.state, c.card, c.controller) !== false) c.log('Buffs itself.'); } }] });
  // Frisky Hunter: Wenn du mich spielst, spiele einen Bird-Token (1 Macht, Deflect) hier.
  define('unl-033', { textDe: 'Wenn du mich spielst, spiele einen Bird-Token (1 Macht, Deflect) hier.',
    triggers: [{ on: 'play', text: 'I am played: Bird token here.', resolve(c) { c.E.createToken(c.state, c.controller, 'bird', c.ev.to, { played: true }); } }] });
  // Mirror Image: Waehle eine Einheit. Spiele einen bereiten Reflection-Token in deine Basis; er wird zur Kopie dieser Einheit und erhaelt Temporary.
  define('unl-200', { textDe: 'Wähle eine Einheit. Spiele einen bereiten Reflection-Token in deine Basis. Er wird zu einer Kopie dieser Einheit und erhält Temporary.', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; const t = c.E.createToken(c.state, c.controller, 'reflection', 'base', { ready: true }); if (!t) return;
      if (u) c.E.becomeCopy(c.state, t, u); c.E.addMod(t, { keywords: ['Temporary'], until: 'permanent' }); c.log('plays a Reflection token' + (u ? ' as a copy of ' + c.E.cardName(u) : '') + ' (Temporary).'); } });
  // Ivern, Green Father (Legende): Wenn du eroberst oder haeltst, darfst du mich erschoepfen: ersetze das Battlefield durch einen Brush-Token.
  const ivernBrush = on => ({ on, who: 'you', text: 'You score: exhaust Ivern, replace a battlefield with Brush?', condition: c => !!c.card && !c.card.exhausted && !c.E.getBf(c.state, c.ev.bf).replaced,
    steps: [c => c.askMay({ key: 'b', prompt: 'Ivern: exhaust and replace ' + c.E.bfName(c.state, c.ev.bf) + ' with Brush?' }),
      c => { if (c.yes('b') && c.card && !c.card.exhausted && c.E.replaceBattlefield(c.state, c.ev.bf, 'brush')) c.card.exhausted = true; }] });
  define('unl-195', { textDe: 'Wenn du eroberst oder hältst, darfst du mich erschöpfen und das Battlefield durch einen Brush-Token ersetzen.', triggers: [ivernBrush('conquer'), ivernBrush('hold')] });
  // Baron Nashor: Beim Spielen kommt Baron Pit ins Spiel (falls nicht da) und ich trete dort ein. Nicht von Gegnern waehlbar. Andere eigene Einheiten +2 Macht.
  define('unl-147', { textDe: 'Beim Spielen kommt der Baron-Pit-Token ins Spiel (falls nicht vorhanden) und ich trete dort ein. Ich kann nicht von Gegnern gewählt werden. Andere eigene Einheiten haben +2 Macht.',
    asPlay: (state, p) => { const b = EE().addBattlefieldToken(state, 'baron_pit', p); return b ? { to: b.id } : null; },
    cantBeChosen: (state, src, byPlayer, target) => target === src && byPlayer !== src.controller,
    mightMod: (state, src, t) => (t !== src && RB.ally(t.controller, src.controller) && (src.zone === 'base' || /^bf/.test(src.zone)) && EE().isUnit(t) ? 2 : 0) });
  // Shepherd's Heirloom: Wenn du dies spielst, erhalte 1 XP. Equip: gib 1 XP aus. (+2 Macht, Equip-Kosten aus dem Text)
  define('unl-158', { textDe: 'Equip: Gib 1 XP aus. +2 Macht. Wenn du dies spielst, erhalte 1 XP.',
    triggers: [{ on: 'play', text: 'I am played: 1 XP.', resolve(c) { c.E.gainXP(c.state, c.controller, 1, "Shepherd's Heirloom"); } }] });
})(typeof globalThis !== 'undefined' ? globalThis : this);
