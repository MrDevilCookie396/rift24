(function (root) { const RB = root.RB = root.RB || {};
  // Radiance (RAD), Gruppe sig. Jede Karte mit RB.Cards.define('rad-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md ("Radiance") und docs/AGENT_BRIEF_CARDS.md.
  // [Deploy], [Disarm N] und [Show Off] liest cards.js aus dem Kartentext (Beweis-Karten: cards.rad.core.js). Typ-Korrekturen der Rohdaten: docs/RULES_RAD.md, per define(code, { type: ... }).
  // Offene Karten: node tools/todo-cards.js RAD <Gruppe>   (Engine-Wuensche: test/requests/rad.sig.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;
  const nm = (c, u) => c.E.cardName(u);
  const isBomb = g => RB.Engine._.E.cardTags(null, g).indexOf('Bomb') >= 0;
  const myUnits = c => c.E.unitsOnBoard(c.state).filter(u => u.controller === c.controller);

  // ================= Signature / Multi =================
  // Hexplosive Minefield (Ziggs): Kille beliebig viele eigene Bomb-Token. Am Zugende spiele ebenso viele Bomb-Token an ein einzelnes Battlefield.
  // Die Anzahl steht im Zug-Flag 'minefield:<id>'; der Trigger liegt am Zauber im Trash und feuert beim Zugende (vor dem Aufraeumen).
  define('rad-142', { textDe: 'Aktion. Töte beliebig viele eigene Bomb-Token. Am Zugende spiele ebenso viele Bomb-Token an ein einzelnes Battlefield.',
    targets: [{ key: 'bomb', prompt: 'Hexplosive Minefield: choose any number of friendly Bomb tokens (kill).', min: 0, max: 99, cand: c => ids(c.E.gearOnBoard(c.state).filter(g => RB.ally(g.controller, c.controller) && isBomb(g))) }],
    resolve(c) {
      let n = 0;
      for (const g of c.tc('bomb')) if (c.E.gearOnBoard(c.state).indexOf(g) >= 0) { c.E.kill(c.state, g); n++; }
      if (n) { c.E.setTurnFlag(c.state, 'minefield:' + c.cardId, n); c.log('kills ' + n + ' Bomb tokens; at end of turn ' + n + ' new ones arrive.'); }
    },
    triggers: [{ on: 'endOfTurn', who: 'any', zone: 'trash', text: 'Hexplosive Minefield: play Bomb tokens to a battlefield.',
      condition: c => !!(c.state.turnFlags && c.state.turnFlags['minefield:' + c.src.id]),
      targets: [H.pickBf({ prompt: 'Hexplosive Minefield: at which battlefield do the Bombs go?', verb: 'Bombs at' })],
      steps: [
        c => { const bf = c.bfPick('bf'), n = (c.state.turnFlags && c.state.turnFlags['minefield:' + c.src.id]) || 0; if (!bf || !n) return;
          for (let i = 0; i < n; i++) c.E.createToken(c.state, c.controller, 'bomb', bf, { played: true, ready: true });
          c.log('plays ' + n + ' Bomb tokens to ' + c.E.bfName(c.state, bf) + '.'); }] }] });

  // Realm of Death (Mordekaiser): Gegnerische Einheit -2 Macht, eigene Einheit +2 Macht (Zug); sie fuegen sich Schaden in Hoehe ihrer Macht zu.
  define('rad-144', { textDe: 'Eine gegnerische Einheit erhält -2 Macht und eine eigene Einheit +2 Macht in diesem Zug. Sie fügen sich gegenseitig Schaden in Höhe ihrer Macht zu.',
    targets: [{ key: 'foe', prompt: 'Realm of Death: choose an enemy unit (-2 Might).', min: 1, max: 1, cand: c => ids(enemy(c)) },
      { key: 'mine', prompt: 'Realm of Death: choose a friendly unit (+2 Might).', min: 1, max: 1, cand: c => ids(friendly(c)) }],
    resolve(c) {
      const e = c.tc('foe')[0], f = c.tc('mine')[0];
      if (e) c.E.addMod(e, { might: -2, until: 'endOfTurn' }); if (f) c.E.addMod(f, { might: 2, until: 'endOfTurn' });
      if (!e || !f) return;
      const me = c.E.getMight(c.state, e), mf = c.E.getMight(c.state, f); c.damage(e, mf); c.damage(f, me);
      c.log(nm(c, f) + ' and ' + nm(c, e) + ' deal ' + mf + ' respectively ' + me + ' damage to each other.');
    } });

  // The Ball (Orianna): [Deploy] kommt aus dem Text. Wenn du dies spielst oder bewegst, waehle eines: ziehe 1 / 2 Schaden an gegnerische Einheiten hier.
  // Ganking gilt nur, solange es eine Einheit ist (Unit-Gear, Orianna: E.makeUnitGear); als Gear bewegt es nur ein Effekt (Ereignis gearMoved), als Einheit bewegt es sich normal (Ereignis move).
  const ballSteps = [c => c.askOption({ key: 'm', prompt: 'The Ball: choose one.', options: ['Draw 1 card.', 'Deal 2 damage to enemy units here.'] }),
    c => {
      if (c.mem.m === 0) { c.draw(1); c.log('draws 1 card (The Ball).'); return; }
      const g = c.E.getCard(c.state, c.src.id), zone = g && g.zone; if (!zone || zone === 'base') return;
      for (const u of c.E.unitsAtZone(c.state, zone).filter(x => RB.foe(x.controller, c.controller))) c.damage(u, 2);
      c.log('deals damage to enemy units at ' + c.E.bfName(c.state, zone) + ' 2 damage each.');
    }];
  define('rad-146', { textDe: 'Deploy. Ganking, solange dies eine Einheit ist. Wenn du dies spielst oder bewegst, wähle eines: Ziehe 1 Karte; oder füge gegnerischen Einheiten hier 2 Schaden zu.',
    triggers: [{ on: 'play', text: 'The Ball played: Draw 1 or 2 damage to enemy units here.', steps: ballSteps },
      { on: 'gearMoved', who: 'any', text: 'The Ball moved: Draw 1 or 2 damage to enemy units here.', condition: c => c.ev.cardId === c.src.id, steps: ballSteps },
      { on: 'move', who: 'self', text: 'The Ball moved (as a unit): Draw 1 or 2 damage to enemy units here.', condition: c => !!c.card && !!c.card.unitGear, steps: ballSteps }] });

  // Ntofo Strikes (K'Sante): Eigene Einheit erhaelt Shield 2 (Zug), dann Schaden in Hoehe ihres Shield an eine gegnerische Einheit.
  define('rad-148', { textDe: 'Aktion. Eine eigene Einheit erhält Shield 2 in diesem Zug; dann füge einer gegnerischen Einheit Schaden in Höhe ihres Shield zu.',
    targets: [{ key: 'mine', prompt: 'Ntofo Strikes: choose a friendly unit (Shield 2).', min: 1, max: 1, cand: c => ids(friendly(c)) },
      { key: 'foe', prompt: 'Ntofo Strikes: choose an enemy unit (damage = Shield).', min: 1, max: 1, cand: c => ids(enemy(c)) }],
    resolve(c) {
      const f = c.tc('mine')[0], e = c.tc('foe')[0]; if (!f) return;
      c.E.addMod(f, { keywords: ['Shield 2'], until: 'endOfTurn' });
      if (!e) return; const s = c.E.hasKeyword(c.state, f, 'Shield'), n = s === true ? 1 : (s || 0);
      if (n > 0) { c.damage(e, n); c.log(nm(c, f) + ' deals ' + nm(c, e) + ' ' + n + ' damage.'); }
    } });

  // Blade of the Exile (Riven): Equip - [A] oder erschoepfe eine eigene Einheit. +3 Macht kommt aus den Rohdaten.
  const ownUnitSpec = { key: 'unit', prompt: 'Equip: choose a friendly unit to attach to.', min: 1, max: 1, cand: c => ids(myUnits(c)) };
  const attachRes = c => { const u = c.tc('unit')[0], g = c.card; if (u && g && c.E.isUnit(u) && u.controller === c.controller) c.E.attach(c.state, g, u, c.controller); };
  // equip: {any: 1} baut die Standard-Equip-Faehigkeit ([A], Index 0, auch fuer Weaponmaster/cardInfo.equip); die zweite Faehigkeit ist die Alternative "exhaust a friendly unit".
  define('rad-150', { textDe: 'Equip: [A] oder erschöpfe eine eigene Einheit. +3 Macht und Ganking für die Einheit.', gives: ['Ganking'], equip: { any: 1 },
    activated: [
      { text: 'Equip: exhaust a friendly unit', equip: true, cost: {},
        targets: [ownUnitSpec, { key: 'tired', cost: true, costAction: 'exhaust', prompt: 'Equip cost: exhaust a friendly unit.', min: 1, max: 1, cand: c => ids(friendly(c).filter(u => !u.exhausted)) }],
        condition: c => !!c.card && !c.card.attachedTo && friendly(c).some(u => !u.exhausted), resolve: attachRes }] });

  // Demacian Standard (Jarvan IV): [Deploy]. Greifen eigene Einheiten hier an, gib einer von ihnen +2 Macht (Zug). Haeltst du hier, darfst du dies auf die Hand zurueckgeben.
  define('rad-156', { textDe: 'Deploy. Wenn eigene Einheiten hier angreifen, erhält eine von ihnen +2 Macht in diesem Zug. Wenn du hier hältst, darfst du dies auf deine Hand zurückgeben.',
    triggers: [
      { on: 'attackAt', who: 'you', here: true, text: 'Demacian Standard: an attacking unit gets +2 Might.',
        condition: c => !!c.card && c.E.unitsAtZone(c.state, c.card.zone).some(u => RB.ally(u.controller, c.controller) && u.attacking),
        steps: [c => { const z = c.card && c.card.zone; if (!z) return; c.askCards({ key: 'u', prompt: 'Demacian Standard: which attacking unit gets +2 Might?', candidates: ids(c.E.unitsAtZone(c.state, z).filter(u => RB.ally(u.controller, c.controller) && u.attacking)), min: 1, max: 1 }); },
          c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (u) { c.E.addMod(u, { might: 2, until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' +2 Might (this turn).'); } }] },
      { on: 'hold', who: 'you', here: true, text: 'You hold here: return Demacian Standard to hand?',
        steps: [c => { if (c.card) c.askMay({ key: 'back', prompt: 'Return Demacian Standard to hand?' }); },
          c => { if (c.yes('back') && c.card && c.card.zone !== 'hand' && c.E.returnToHand(c.state, c.card)) c.log('returns Demacian Standard to hand.'); }] }] });

  // ================= Legenden =================
  // Ekko: [Empower] kommt aus dem Text. Entempowere mich, erschoepfen: Die naechste Einheit, die du in diesem Zug spielst, kostet [2][A] weniger und wird am Zugende getoetet.
  // Zug-Flag 'ekko:<p>' = naechste Einheit; beim Spielen wird die Einheit mit dem Mod ekkoKill markiert, der endOfTurn-Trigger toetet sie.
  define('rad-139', { textDe: 'Empower [1], Erschöpfen. Entempowere mich, erschöpfen: Die nächste Einheit, die du in diesem Zug spielst, kostet [2][A] weniger und wird am Zugende getötet.',
    costAura: (state, src, p, card) => (defs[card.defId].type === 'unit' && state.turnFlags && state.turnFlags['ekko:' + p] ? { energy: -2, any: -1, min: 0 } : null),
    activated: [{ text: 'Disempower me, exhaust: the next unit costs [2][A] less and dies at end of turn.', cost: { exhaust: true, disempower: true },
      resolve(c) { c.E.setTurnFlag(c.state, 'ekko:' + c.controller); c.log('The next unit costs [2][A] less and dies at end of turn.'); } }],
    triggers: [
      { on: 'played', who: 'you', text: 'Ekko: the played unit dies at end of turn.', condition: c => c.ev.ctype === 'unit' && !!(c.state.turnFlags && c.state.turnFlags['ekko:' + c.controller]),
        resolve(c) { const u = c.E.getCard(c.state, c.ev.cardId); c.state.turnFlags['ekko:' + c.controller] = 0; if (u) { c.E.addMod(u, { ekkoKill: c.controller, until: 'endOfTurn' }); c.log(nm(c, u) + ' dies at end of turn.'); } } },
      { on: 'endOfTurn', who: 'any', text: 'Ekko: the marked unit is killed.', condition: c => c.E.unitsOnBoard(c.state).some(u => u.mods.some(m => m.ekkoKill === c.controller)),
        resolve(c) { for (const u of c.E.unitsOnBoard(c.state).filter(x => x.mods.some(m => m.ekkoKill === c.controller))) { c.log(nm(c, u) + ' is killed (Ekko).'); c.E.kill(c.state, u); } } }] });

  // Yordle, Hexplosives Expert (Ziggs): [1][A], erschoepfen: Spiele einen Bomb-Gear-Token an ein Battlefield.
  define('rad-141', { textDe: '[1][A], Erschöpfen: Spiele einen Bomb-Gear-Token an ein Battlefield.',
    activated: [{ text: '[1][A], Exhaust: play a Bomb token to a battlefield.', cost: { exhaust: true, energy: 1, any: 1 },
      targets: [H.pickBf({ prompt: 'Ziggs: at which battlefield does the Bomb go?', verb: 'Bomb at' })],
      steps: [
        c => { const bf = c.bfPick('bf'); if (bf && c.E.createToken(c.state, c.controller, 'bomb', bf, { played: true, ready: true })) c.log('plays a Bomb token to ' + c.E.bfName(c.state, bf) + '.'); }] }] });

  // K'Sante: [1], erschoepfen: Eine eigene Einheit hat in diesem Zug [Assault] in Hoehe ihres [Shield] (dynamisch, solange der Mod gilt).
  let ksGuard = false;
  define('rad-147', { textDe: '[1], Exhaust: a friendly unit has Assault equal to its Shield this turn.',
    grants: (state, src, t) => {
      if (ksGuard || !t.mods || !t.mods.some(m => m.ksAssault === src.controller)) return null;
      ksGuard = true; try { const s = EE().hasKeyword(state, t, 'Shield'); return s ? ['Assault ' + (s === true ? 1 : s)] : null; } finally { ksGuard = false; }
    },
    activated: [{ text: '[1], Exhaust: a friendly unit has Assault equal to its Shield this turn.', cost: { exhaust: true, energy: 1 }, targets: [friendlyUnit],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { ksAssault: c.controller, until: 'endOfTurn' }); c.log(nm(c, u) + ' has Assault equal to its Shield this turn.'); } } }] });

  // Riven: Einheiten, die du zu Battlefields spielst, die du kontrollierst, kommen bereit ins Spiel.
  define('rad-149', { textDe: 'Einheiten, die du zu Battlefields spielst, die du kontrollierst, kommen bereit ins Spiel.',
    enterReadyAura: (state, src, card) => {
      if (defs[card.defId].type !== 'unit' || !/^bf/.test(card.zone)) return false;
      const b = EE().getBf(state, card.zone); return !!b && b.controller === src.controller;
    } });

  // Evelynn: Einmal je Zug, wenn du eine Karte verdeckt spielst, ziehe 1; ist es nicht dein Zug, wirf dann 1 ab.
  define('rad-153', { textDe: 'Einmal je Zug: Wenn du eine Karte von verdeckt spielst, ziehe 1. Ist es nicht dein Zug, wirf danach 1 Karte ab.',
    triggers: [{ on: 'played', who: 'you', oncePerTurn: true, text: 'Evelynn: hidden card played, Draw 1.', condition: c => !!c.ev.fromHidden,
      steps: [c => { c.draw(1); c.log('draws 1 card (Evelynn).'); if (c.state.active !== c.controller && c.me.hand.length) c.askCards({ key: 'd', prompt: 'Evelynn: discard 1 card.', candidates: ids(c.me.hand), min: 1, max: 1 }); },
        c => { for (const id of c.mem.d || []) c.E.discard(c.state, c.controller, id); }] }] });

  // Jarvan IV: Spielst du ein Gear mit [Deploy], darfst du mich erschoepfen und [A] bezahlen, um eine eigene Einheit zu diesem Battlefield zu bewegen.
  const jarvanCands = (c, bf) => myUnits(c).filter(u => u.zone !== bf && (u.zone === 'base' || c.E.hasKeyword(c.state, u, 'Ganking')));
  define('rad-155', { textDe: 'Wenn du ein Gear mit Deploy spielst, darfst du mich erschöpfen und [A] bezahlen, um eine eigene Einheit zu diesem Battlefield zu bewegen.',
    triggers: [{ on: 'played', who: 'you', text: 'Jarvan IV: Deploy gear played, move a unit here?',
      condition: c => { if (c.ev.ctype !== 'gear' || !c.card || c.card.exhausted || !c.canPay({ any: 1 })) return false; const g = c.E.getCard(c.state, c.ev.cardId); return !!g && !!defs[g.defId].keywords.Deploy && /^bf/.test(g.zone) && jarvanCands(c, g.zone).length > 0; },
      steps: [c => c.askMay({ key: 'go', prompt: 'Jarvan IV: exhaust your Legend and pay [A] to move a friendly unit to the Deploy gear?' }),
        c => {
          if (!c.yes('go')) return; const g = c.E.getCard(c.state, c.ev.cardId); if (!g || !/^bf/.test(g.zone) || !c.card || c.card.exhausted || !c.canPay({ any: 1 })) return;
          const cands = jarvanCands(c, g.zone); if (!cands.length || !c.pay({ any: 1 })) return;
          c.E.exhaust(c.card); c.mem.bf = g.zone;
          c.askCards({ key: 'u', prompt: 'Jarvan IV: Which friendly unit becomes ' + c.E.bfName(c.state, g.zone) + ' moved?', candidates: ids(cands), min: 1, max: 1 });
        },
        c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (u && c.mem.bf && c.E.moveUnit(c.state, u, c.mem.bf, { effect: true })) c.log('moves ' + nm(c, u) + ' to ' + c.E.bfName(c.state, c.mem.bf) + '.'); }] }] });

})(typeof globalThis !== 'undefined' ? globalThis : this);
