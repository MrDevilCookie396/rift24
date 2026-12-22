(function (root) { const RB = root.RB = root.RB || {};
  // Radiance (RAD), Gruppe body. Jede Karte mit RB.Cards.define('rad-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md ("Radiance") und docs/AGENT_BRIEF_CARDS.md.
  // [Deploy], [Disarm N] und [Show Off] liest cards.js aus dem Kartentext (Beweis-Karten: cards.rad.core.js). Typ-Korrekturen der Rohdaten: docs/RULES_RAD.md, per define(code, { type: ... }).
  // Offene Karten: node tools/todo-cards.js RAD <Gruppe>   (Engine-Wuensche: test/requests/rad.body.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;
  const nm = (c, u) => c.E.cardName(u);
  const atMyBf = (src, t) => /^bf/.test(src.zone) && t.zone === src.zone;
  const gearEnergy = g => defs[g.defId].energy || 0;   // Token-Gear ohne Energiekosten zaehlt als 0

  // Bilgewater Tracker: Wenn du mich spielst, verursache je 1 Schaden an bis zu 2 Einheiten.
  define('rad-003', { textDe: 'Wenn du mich spielst, füge jeweils bis zu 2 Einheiten 1 Schaden zu.',
    triggers: [{ on: 'play', text: 'Played: 1 damage to up to 2 units.',
      targets: [{ key: 'units', prompt: 'Bilgewater Tracker: choose up to 2 units (1 damage each).', min: 0, max: 2, cand: c => ids(c.E.unitsOnBoard(c.state)) }],
      resolve(c) { for (const u of c.tc('units')) c.damage(u, 1); } }] });

  // Overloaded Traveler (Rohdaten: Zauber, ist eine Einheit): Solange ein eigenes Gear mit [Deploy] an meinem Battlefield liegt, habe ich +1 Macht.
  define('rad-072', { type: 'unit', textDe: 'Solange ein eigenes Gear mit Deploy an meinem Battlefield liegt, habe ich +1 Macht.',
    mightMod: (state, src, t) => (t === src && /^bf/.test(src.zone) && EE().gearAtZone(state, src.zone).some(g => RB.ally(g.controller, src.controller) && defs[g.defId].keywords.Deploy) ? 1 : 0) });

  // Raving Witness: Wenn ich mich bewege, decke die oberste Karte deines Decks auf. Mighty: ziehe sie, sonst recycle sie.
  define('rad-074', { textDe: 'Wenn ich mich bewege, decke die oberste Karte deines Decks auf. Ist sie Mighty, ziehe sie; sonst recycle sie.',
    triggers: [{ on: 'move', text: 'Moved: reveal the top card (Mighty: draw it, otherwise recycle it).',
      resolve(c) { const top = c.E.revealTop(c.state, c.controller, 1)[0]; if (!top) return;
        if (c.E.isMighty(c.state, top)) { c.E.moveCardTo(c.state, top, 'hand'); c.log('reveals ' + nm(c, top) + ' (Mighty) and draws it.'); }
        else { c.E.recycleCard(c.state, top); c.log('reveals ' + nm(c, top) + ' and recycles it.'); } } }] });

  // Skystrike Squadron: Zusatzkosten (optional): eigenes Gear auf die Hand zurueck; dann koste ich [2] weniger. Deflect (Rohtext).
  define('rad-075', { textDe: 'Du darfst als Zusatzkosten ein eigenes Gear auf die Hand zurückgeben; dann koste ich 2 weniger. Deflect.',
    targets: [{ key: 'gear', prompt: 'Skystrike Squadron: return a friendly gear to hand (additional cost, I cost 2 less)?', cost: true, costAction: 'returnToHand', reduce: { energy: 2 }, min: 0, max: 1,
      cand: c => ids(c.E.gearOnBoard(c.state).filter(g => RB.ally(g.controller, c.controller))) }] });

  // Sneaky Zeebles: Wenn ich erobere, [Add] [A].
  define('rad-076', { textDe: 'Wenn ich erobere, erhalte 1 beliebige Power ([A]).',
    triggers: [{ on: 'conquer', who: 'self', text: 'Conquered: add 1 Power ([A]).', resolve(c) { c.E.addMana(c.state, c.controller, { any: 1 }); c.log('adds [A].'); } }] });

  // Wrath of the Freljord: Ich komme bereit ins Spiel. Shield 3 (Rohtext).
  define('rad-077', { textDe: 'Ich komme bereit ins Spiel. Shield 3.', enterReady: true });

  // Armored Tusker: Shield 3, Tank (Rohtext). Wenn ich mich bewege, darfst du Schaden in Hoehe meines Shield einer Einheit auf einem Battlefield zufuegen.
  define('rad-078', { textDe: 'Shield 3, Tank. Wenn ich mich bewege, darfst du einer Einheit auf einem Battlefield Schaden in Höhe meines Shield zufügen.',
    triggers: [{ on: 'move', text: 'Moved: deal damage equal to my Shield to a unit at a battlefield.',
      targets: [{ key: 'unit', prompt: 'Armored Tusker: choose a unit at a battlefield (damage = my Shield), or none.', min: 0, max: 1, cand: c => ids(atBf(c.E.unitsOnBoard(c.state))) }],
      resolve(c) { const u = c.tc('unit')[0], sh = c.E.hasKeyword(c.state, c.src, 'Shield'), n = sh === true ? 1 : (sh || 0); if (u && n > 0) { c.damage(u, n); c.log('deals ' + nm(c, u) + ' ' + n + ' damage (Shield).'); } } }] });

  // Avalanche: 3 Schaden an alle Einheiten in Basen.
  define('rad-079', { textDe: '3 Schaden an alle Einheiten in Basen.',
    resolve(c) { for (const u of c.E.unitsAtZone(c.state, 'base').slice()) c.damage(u, 3); c.log('deals 3 damage to all units in bases.'); } });

  // Bloodscent Swarm: Ich koste [2] weniger fuer jedes Battlefield, das du in diesem Zug erobert hast.
  define('rad-080', { textDe: 'Ich koste 2 weniger für jedes Battlefield, das du in diesem Zug erobert hast.',
    costMod: c => { const n = new Set(c.state.players[c.controller].conquered).size; return n ? { energy: -2 * n } : null; } });

  // Stalwart Goatherd: Shield 2 (Rohtext). Wenn du mich spielst, darfst du ein Gear mit Energiekosten 4 oder weniger toeten.
  define('rad-083', { textDe: 'Shield 2. Wenn du mich spielst, darfst du ein Gear mit Energiekosten 4 oder weniger töten.',
    triggers: [{ on: 'play', text: 'Played: kill a gear with Energy cost 4 or less.',
      targets: [{ key: 'gear', prompt: 'Stalwart Goatherd: choose a gear with Energy cost 4 or less (kill), or none.', min: 0, max: 1, cand: c => ids(c.E.gearOnBoard(c.state).filter(g => gearEnergy(g) <= 4)) }],
      resolve(c) { const g = c.tc('gear')[0]; if (g && gearEnergy(g) <= 4) { c.E.kill(c.state, g); c.log('kills ' + nm(c, g) + '.'); } } }] });

  // Cataclysm: Gegner koennen in diesem Zug keine Zauber spielen. Bewege eine eigene Einheit zu einem gegnerisch besetzten Battlefield.
  const cataDest = (c, u) => c.state.battlefields.map(b => b.id).filter(id => id !== u.zone && c.E.unitsAtZone(c.state, id).some(x => RB.foe(x.controller, c.controller)));
  define('rad-084', { textDe: 'Gegner können in diesem Zug keine Zauber spielen. Bewege eine eigene Einheit zu einem von Gegnern besetzten Battlefield.',
    targets: [{ key: 'unit', prompt: 'Cataclysm: choose a friendly unit (it moves to a battlefield occupied by an enemy).', min: 1, max: 1, cand: c => ids(friendly(c).filter(u => cataDest(c, u).length)) },
      H.pickDest('unit', cataDest, { prompt: 'Cataclysm: to which enemy-occupied battlefield?' })],
    steps: [c => { for (const o of c.E.foes(c.state, c.controller)) c.E.addPlMod(c.state, o, { type: 'noPlay', ctype: 'spell' }); c.log('Opponents cannot play spells this turn.'); },
      c => { const u = c.tc('unit')[0], bf = (c.choices._dest || [])[0]; if (u && bf && cataDest(c, u).indexOf(bf) >= 0 && bf && RB.ally(u.controller, c.controller)) { c.log('moves ' + nm(c, u) + ' to ' + c.E.bfName(c.state, bf) + '.'); c.E.moveUnit(c.state, u, bf, { effect: true }); } }] });

  // Graves, Blasting Through: Wenn ich angreife oder verteidige, Schaden in Hoehe meiner Macht an alle gegnerischen Einheiten hier. Ich verursache keinen Kampfschaden.
  const gravesBlast = { text: 'Combat: deal damage equal to my Might to all enemy units here.',
    resolve(c) { const g = c.card; if (!g || !/^bf/.test(g.zone)) return; const n = c.E.getMight(c.state, g); if (n <= 0) return;
      for (const u of c.E.unitsAtZone(c.state, g.zone).filter(x => RB.foe(x.controller, c.controller))) c.damage(u, n);
      c.log('deals ' + n + ' damage to all enemy units here.'); } };
  define('rad-085', { textDe: 'Wenn ich angreife oder verteidige, füge allen gegnerischen Einheiten hier Schaden in Höhe meiner Macht zu. Ich verursache keinen Kampfschaden.', noCombatDamage: true,
    triggers: [Object.assign({ on: 'attack', who: 'self' }, gravesBlast), Object.assign({ on: 'defend', who: 'self' }, gravesBlast)] });

  // K'Sante, Courageous: Accelerate, Shield 2 (Rohtext). Wenn ich halte, channele 1 Rune.
  define('rad-086', { textDe: 'Accelerate, Shield 2. Wenn ich halte, channele 1 Rune.',
    triggers: [{ on: 'hold', who: 'self', text: 'Held: channel 1 Rune.', resolve(c) { c.E.channel(c.state, c.controller, 1, false); } }] });

  // Portable Portal (Rohdaten: Einheit, ist ein Deploy-Gear): Wenn du dies spielst, darfst du [C] zahlen, um eine Einheit hier bereit zu machen. Eigene Einheiten hier haben Ganking.
  define('rad-087', { type: 'gear', textDe: 'Deploy. Wenn du dies spielst, darfst du [C] zahlen, um eine Einheit hier bereit zu machen. Eigene Einheiten hier haben Ganking.',
    grants: (state, src, t) => (EE().isUnit(t) && RB.ally(t.controller, src.controller) && atMyBf(src, t) ? ['Ganking'] : null),
    triggers: [{ on: 'play', text: 'Played: pay [C] to ready a unit here?',
      steps: [c => { if (c.card && /^bf/.test(c.card.zone) && c.E.unitsAtZone(c.state, c.card.zone).length && c.canPay({ power: 1, domains: c.def.domains.slice() })) c.askMay({ key: 'p', prompt: 'Portable Portal: pay [C] to ready a unit here?' }); },
        c => { if (!c.yes('p') || !c.card || !/^bf/.test(c.card.zone)) return; if (!c.pay({ power: 1, domains: c.def.domains.slice() })) return;
          c.askCards({ key: 'u', prompt: 'Portable Portal: which unit here do you ready?', candidates: ids(c.E.unitsAtZone(c.state, c.card.zone)), min: 1, max: 1 }); },
        c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (u) { c.E.readyCard(c.state, u, c.controller); c.log('readies ' + nm(c, u) + ' ready.'); } }] }] });

  // Staunch Survivor: Assault 2, Shield 2 (Rohtext). Hier gilt Shield "as an attacker OR defender": die Engine gibt Shield nur dem Verteidiger, den Angreifer-Anteil liefert mightMod.
  define('rad-088', { textDe: 'Assault 2, Shield 2 (+2 Macht als Angreifer oder Verteidiger).',
    mightMod: (state, src, t) => { if (t !== src || !src.attacking) return 0; const s = EE().hasKeyword(state, src, 'Shield'); return s === true ? 1 : (s || 0); } });

  // Titanic Shrine: Wenn du eine Einheit mit mehr Macht als jede andere Einheit auf dem Brett spielst, erschoepfe mich, um 1 Karte zu ziehen.
  const shrineOk = c => { if (!c.card || c.card.exhausted) return false; const u = c.E.getCard(c.state, c.ev.cardId); if (!u || !c.E.isUnit(u) || c.ev.ctype !== 'unit') return false;
    const all = c.E.unitsOnBoard(c.state); if (all.indexOf(u) < 0) return false; const m = c.E.getMight(c.state, u); return all.every(x => x === u || c.E.getMight(c.state, x) < m); };
  define('rad-089', { textDe: 'Wenn du eine Einheit mit mehr Macht als jede andere Einheit auf dem Brett spielst, erschöpfe mich, um 1 Karte zu ziehen.',
    triggers: ['played', 'tokenPlayed'].map(on => ({ on, who: 'you', text: 'Strongest unit played: exhaust, draw 1 card.', condition: shrineOk,
      resolve(c) { if (!c.card || c.card.exhausted) return; c.E.exhaustCard(c.state, c.card); c.draw(1); c.log('exhausts Titanic Shrine and draws 1 card.'); } })) });

  // Evelynn, Consuming: Ambush (Rohtext). Wenn du eine Karte von verdeckt spielst, mache mich bereit und gib mir +1 Macht in diesem Zug.
  define('rad-090', { textDe: 'Ambush. Wenn du eine Karte von verdeckt spielst, mache mich bereit und ich erhalte in diesem Zug +1 Macht.',
    triggers: [{ on: 'played', who: 'you', text: 'Card played from hidden: Ready me, +1 Might.', condition: c => !!c.ev.fromHidden && !!c.card,
      resolve(c) { if (!c.card) return; c.E.readyCard(c.state, c.card, c.controller); c.E.addMod(c.card, { might: 1, until: 'endOfTurn' }); c.log('readies itself and gets +1 Might.'); } }] });

  // The Good Stuff: Deploy (Rohtext). Wenn du dies spielst, wirf 1 ab, dann ziehe 3. Wenn du hier haeltst, gib dies auf die Hand seines Besitzers zurueck.
  define('rad-106', { textDe: 'Deploy. Wenn du dies spielst, wirf 1 Karte ab, dann ziehe 3. Wenn du hier hältst, gib dies auf die Hand zurück.',
    triggers: [{ on: 'play', text: 'Played: discard 1 card, then Draw 3.',
        steps: [c => { c.askCards({ key: 'd', prompt: 'The Good Stuff: discard 1 card.', candidates: ids(c.me.hand), min: 1, max: 1 }); },
          c => { for (const id of c.mem.d || []) c.E.discard(c.state, c.controller, id); c.draw(3); c.log('discards and draws 3 cards.'); }] },
      { on: 'hold', who: 'you', here: true, text: 'Held here: return to hand.', condition: c => !!c.card,
        resolve(c) { if (c.card) { c.E.returnToHand(c.state, c.card); c.log('returns ' + nm(c, c.card) + ' back to hand.'); } } }] });

  // Burn Away (Rohdaten: Gear, ist ein Zauber): Verbanne eine Einheit mit Macht 3 oder weniger oder ein Gear. Burn 2.
  const burnCand = c => ids(c.E.unitsOnBoard(c.state).filter(u => c.E.getMight(c.state, u) <= 3).concat(c.E.gearOnBoard(c.state)));
  define('rad-124', { type: 'spell', textDe: 'Verbanne eine Einheit mit Macht 3 oder weniger oder ein Gear. Burn 2.',
    targets: [{ key: 't', prompt: 'Burn Away: choose a unit with Might 3 or less or a gear (banish).', min: 1, max: 1, cand: burnCand }],
    resolve(c) { const t = c.tc('t')[0]; if (!t || (c.E.isUnit(t) && c.E.getMight(c.state, t) > 3)) return;
      c.E.banish(c.state, t); c.log('banishes ' + nm(c, t) + '.'); c.E.burn(c.state, c.controller, 2); } });

})(typeof globalThis !== 'undefined' ? globalThis : this);
