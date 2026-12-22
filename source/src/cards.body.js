(function (root) { const RB = root.RB = root.RB || {};
  // Karten der Domaene Body (Origins). Phase B: jede Karte mit RB.Cards.define('ogn-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und
  // Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md. Offene Karten: node tools/todo-cards.js Body
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;

  // ---- REFERENZKARTEN (Phase A): Buff, enter ready, "When I attack" ----
  // Pit Rookie: buffe eine ANDERE eigene Einheit (Ziel wird beim Auslegen des Triggers gewaehlt; keine Einheit -> kein Trigger).
  define('ogn-136', { textDe: 'Wenn du mich spielst: buffe eine andere eigene Einheit.',
    triggers: [{ on: 'play', text: 'Buff another friendly unit.',
      targets: [{ key: 'unit', prompt: 'Choose another friendly unit (Buff).', min: 1, max: 1, cand: c => ids(friendly(c)).filter(id => !c.card || id !== c.card.id) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.buffCard(c.state, u, c.controller); } }] });
  // Warwick, Hunter: enterReady (statisch) + Angriffs-Trigger, der alle beschaedigten gegnerischen Einheiten HIER toetet.
  define('ogn-159', { enterReady: true, textDe: 'Ich komme bereit ins Spiel. Wenn ich angreife: töte alle beschädigten gegnerischen Einheiten hier.',
    triggers: [{ on: 'attack', text: 'Kill all damaged enemy units here.', resolve(c) {
      if (!c.card) return; for (const u of c.E.unitsAtZone(c.state, c.card.zone)) if (RB.foe(u.controller, c.controller) && u.damage > 0) c.E.kill(c.state, u);
    } }] });

  // ---- Phase B: restliche Body-Karten ----
  const buff = (c, u) => { if (u) c.E.buffCard(c.state, u, c.controller); };
  const ready = (c, u) => { if (u) c.E.readyCard(c.state, u, c.controller); };
  const isUnitC = u => { const t = defs[u.defId].type; return t === 'unit' || t === 'token'; };
  const isBfZone = z => /^bf\d$/.test(z);
  const duel = (c, a, b) => {   // beide verursachen einander Schaden in Hoehe ihrer Macht (gleichzeitig berechnet, kein Bonusschaden)
    if (!a || !b) return;
    const ma = c.E.getMight(c.state, a), mb = c.E.getMight(c.state, b);
    c.E.dealDamage(c.state, b, ma, { controller: c.controller, kind: 'unit' });
    c.E.dealDamage(c.state, a, mb, { controller: c.controller, kind: 'unit' });
    c.log(c.E.cardName(a) + ' and ' + c.E.cardName(b) + ' deal damage to each other.');
  };

  define('ogn-124', { textDe: 'Erschöpfen: buffe eine erschöpfte eigene Einheit.',
    activated: [{ text: 'Exhaust: Buff an exhausted friendly unit.', cost: { exhaust: true },
      targets: [{ key: 'unit', prompt: 'Choose an exhausted friendly unit (Buff).', min: 1, max: 1, cand: c => ids(friendly(c).filter(u => u.exhausted)) }],
      resolve(c) { buff(c, c.tc('unit')[0]); } }] });
  define('ogn-125', { textDe: 'Solange ich gebufft bin, habe ich Ganking.',
    grants: (state, src, t) => (t === src && src.buffed ? ['Ganking'] : []) });
  define('ogn-128', { textDe: 'Wähle eine eigene und eine gegnerische Einheit: sie verursachen einander Schaden in Höhe ihrer Macht.',
    targets: [{ key: 'mine', prompt: 'Choose a friendly unit.', min: 1, max: 1, cand: c => ids(friendly(c)) },
      { key: 'theirs', prompt: 'Choose an enemy unit.', min: 1, max: 1, cand: c => ids(enemy(c)) }],
    resolve(c) { duel(c, c.tc('mine')[0], c.tc('theirs')[0]); } });
  define('ogn-133', { textDe: 'Reaction: 1 Schaden an alle Einheiten auf Battlefields.',
    resolve(c) { for (const u of atBf(c.E.unitsOnBoard(c.state))) c.damage(u, 1); } });
  define('ogn-135', { textDe: 'Hidden: verdeckt legen (A), später für 0 als Reaction spielen.' });
  define('ogn-138', { textDe: 'Channele 2 Runen erschöpft. Konntest du nicht 2 channeln: ziehe 1.',
    resolve(c) { if (c.E.channel(c.state, c.controller, 2, true) < 2) c.draw(1); } });
  define('ogn-139', { textDe: 'Wenn du eine andere Einheit spielst: buffe mich.',
    triggers: [{ on: 'played', text: 'Another unit played: Buff me.', condition: c => c.ev.ctype === 'unit' && c.ev.cardId !== c.cardId,
      resolve(c) { buff(c, c.card); } }] });
  define('ogn-140', { textDe: 'Die Energiekosten deiner Dragons sind um 2 reduziert (mindestens 1).',
    costAura: (state, src, p, card) => (defs[card.defId].type === 'unit' && RB.Engine._.E.cardTags(null, card).indexOf('Dragon') >= 0 ? { energy: -2, min: 1 } : null) });
  define('ogn-141', { textDe: 'Wenn du mich spielst: buffe bis zu zwei andere eigene Einheiten.',
    triggers: [{ on: 'play', text: 'Buff up to two other friendly units.',
      targets: [{ key: 'units', prompt: 'Choose up to two other friendly units (Buff).', min: 0, max: 2, cand: c => ids(friendly(c)).filter(id => id !== c.cardId) }],
      resolve(c) { for (const u of c.tc('units')) buff(c, u); } }] });
  define('ogn-143', { textDe: 'Wenn du eine eigene Einheit bereit machst: sie erhält +1 Macht in diesem Zug.',
    triggers: [{ on: 'ready', text: 'Unit readied: +1 Might.',
      condition: c => { const u = c.E.getCard(c.state, c.ev.cardId); return !!u && isUnitC(u) && RB.ally(u.controller, c.controller); },
      resolve(c) { const u = c.E.getCard(c.state, c.ev.cardId); if (u && isUnitC(u) && (u.zone === 'base' || isBfZone(u.zone))) c.E.addMod(u, { might: 1, until: 'endOfTurn' }); } }] });
  define('ogn-145', { textDe: 'Reaction: Verhindere allen Schaden durch Zauber und Fähigkeiten in diesem Zug.',
    resolve(c) { c.E.setTurnFlag(c.state, 'preventSpellDamage'); c.log('prevents all spell and ability damage this turn.'); } });
  define('ogn-146', { textDe: 'Zusatzkosten: du darfst einen Buff ausgeben; dann ignoriere die Kosten. Mache eine Einheit bereit.',
    targets: [{ key: 'buff', cost: true, costAction: 'spendBuff', free: true, prompt: 'Additional cost: spend a Buff (ignore the cost)? (None = pay normally)', min: 0, max: 1, cand: c => ids(H.mine(c).filter(u => u.buffed)) },
      { key: 'unit', prompt: 'Choose a unit (Ready it).', min: 1, max: 1, cand: c => ids(c.E.unitsOnBoard(c.state)) }],
    resolve(c) { ready(c, c.tc('unit')[0]); } });
  define('ogn-147', { textDe: 'Wenn du mich spielst: du darfst einen Buff ausgeben, um mich zu buffen und bereit zu machen.',
    triggers: [{ on: 'play', text: 'Spend a Buff: Buff me and ready me?', condition: c => !!c.card && H.mine(c).some(u => u.buffed),
      steps: [c => { const cands = ids(H.mine(c).filter(u => u.buffed)); if (c.card && cands.length) c.askCards({ key: 'u', prompt: 'Which Buff do you spend (Buff me and ready me)? (None = do nothing)', candidates: cands, min: 0, max: 1 }); },
        c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (!u || !c.card || !c.E.spendBuff(c.state, u)) return; c.log('spends the buff of ' + c.E.cardName(u) + '.'); buff(c, c.card); ready(c, c.card); }] }] });
  define('ogn-148', { textDe: 'Wenn ich angreife: 3 Schaden an alle gegnerischen Einheiten hier.',
    triggers: [{ on: 'attack', text: '3 damage to all enemy units here.', resolve(c) {
      if (!c.card) return; for (const u of c.E.unitsAtZone(c.state, c.card.zone).filter(x => RB.foe(x.controller, c.controller))) c.damage(u, 3);
    } }] });
  define('ogn-149', { textDe: 'Wenn du mich spielst: wähle eine gegnerische Einheit auf einem Battlefield; wir verursachen einander Schaden in Höhe unserer Macht.',
    triggers: [{ on: 'play', text: 'Enemy unit at a battlefield: we deal damage to each other.',
      targets: [{ key: 'unit', prompt: 'Choose an enemy unit at a battlefield.', min: 1, max: 1, cand: c => ids(atBf(enemy(c))) }],
      resolve(c) { if (c.card) duel(c, c.card, c.tc('unit')[0]); } }] });
  define('ogn-150', { textDe: 'Accelerate, Assault. Beim Spielen darfst du beliebig viele Buffs ausgeben; jeder reduziert meine Power-Kosten um 1.',
    targets: [{ key: 'buffs', cost: true, costAction: 'spendBuff', reduce: { power: 1 }, prompt: 'Additional cost: spend any number of Buffs (-1 Power each)?', min: 0, max: 99, cand: c => ids(H.mine(c).filter(u => u.buffed)) }] });
  define('ogn-151', { textDe: 'Accelerate. Andere gebuffte eigene Einheiten an meinem Battlefield haben +2 Macht.',
    mightMod(state, src, t) { return (t !== src && isBfZone(src.zone) && t.zone === src.zone && RB.ally(t.controller, src.controller) && t.buffed && isUnitC(t)) ? 2 : 0; } });
  const MIST = { power: 1, domains: ['Body'] };   // [C] = 1 Power der Domaene der Karte (Review Phase C: vorher beliebige Domaene)
  define('ogn-152', { textDe: 'Wenn du eine eigene Einheit buffst: du darfst 1 Body-Power bezahlen und mich erschöpfen, um sie bereit zu machen.',
    triggers: [{ on: 'buff', who: 'any', text: 'Unit buffed: pay and exhaust to ready it?',
      condition: c => { const u = c.E.getCard(c.state, c.ev.cardId); return c.ev.targetCtrl === c.controller && !!c.card && !c.card.exhausted && !!u && u.exhausted && c.canPay(MIST); },
      steps: [c => { const u = c.E.getCard(c.state, c.ev.cardId); if (c.card && !c.card.exhausted && u && u.exhausted && c.canPay(MIST)) c.askMay({ key: 'm', prompt: 'Mistfall: pay 1 Power and exhaust to ' + c.E.cardName(u) + ' ready?' }); },
        c => { const u = c.E.getCard(c.state, c.ev.cardId); if (!c.yes('m') || !c.card || c.card.exhausted || !u || !u.exhausted) return;
          if (!c.pay(MIST)) return; c.card.exhausted = true; ready(c, u); }] }] });
  define('ogn-153', { textDe: 'Für jede eigene Einheit darfst du ihren Buff ausgeben, um sie bereit zu machen. Dann buffe alle eigenen Einheiten.',
    steps: [c => { const cands = ids(friendly(c).filter(u => u.buffed)); if (cands.length) c.askCards({ key: 'sp', prompt: 'Which Buffs do you spend (Ready the unit)?', candidates: cands, min: 0, max: cands.length }); },
      c => { for (const id of (c.mem.sp || [])) { const u = c.E.getCard(c.state, id); if (u && c.E.spendBuff(c.state, u)) ready(c, u); }
        for (const u of friendly(c)) buff(c, u); }] });
  define('ogn-154', { textDe: 'Eine Einheit erhält +7 Macht in diesem Zug.', targets: [H.unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.addMod(u, { might: 7, until: 'endOfTurn' }); } });
  define('ogn-155', { textDe: 'Deflect. Wenn ich erobere: ziehe 1 oder channele 1 Rune erschöpft.',
    triggers: [{ on: 'conquer', who: 'self', text: 'Conquer: Draw 1 or channel 1 Rune exhausted.',
      steps: [c => c.askOption({ key: 'o', prompt: 'Qiyana: draw or channel a Rune?', options: ['Draw 1', 'Channel 1 Rune exhausted'] }),
        c => { if (c.mem.o === 1) c.E.channel(c.state, c.controller, 1, true); else c.draw(1); }] }] });
  define('ogn-156', { textDe: 'Der Gegner zeigt seine Hand. Wähle eine Nicht-Einheit daraus und recycle sie.',
    steps: [c => {
      const hand = c.E.revealHand(c.state, c.controller, c.oppIdx);
      const cands = hand.filter(x => defs[x.defId].type !== 'unit');
      c.askCards({ key: 'pick', prompt: 'Sabotage: choose a non-unit card from the opponent\'s hand (recycle it).', candidates: ids(cands), min: 1, max: 1, cards: hand.map(x => ({ id: x.id, defId: x.defId })) });
    }, c => { const x = c.E.getCard(c.state, (c.mem.pick || [])[0]); if (x && x.zone === 'hand') { c.log('recycles ' + c.E.cardName(x) + ' from the opponent\'s hand.'); c.E.recycleCard(c.state, x); } }] });
  // Udyr: vier Faehigkeiten (je eine Option, jede nur einmal pro Zug); Ziele werden bei der Aktivierung gewaehlt (Deflect wird bezahlt).
  const udyrFlag = (c, i) => c.E.turnFlag(c.state, 'udyr:' + c.cardId + ':' + i);
  const udyrAb = (i, text, targets, resolve) => ({ text: 'Spend buff: ' + text, cost: { spendBuff: true }, condition: c => !udyrFlag(c, i), targets, resolve(c) { c.E.setTurnFlag(c.state, 'udyr:' + c.cardId + ':' + i, 1); resolve(c); } });
  define('ogn-157', { textDe: 'Buff ausgeben: wähle eine Option, die du in diesem Zug noch nicht gewählt hast: 2 Schaden / Betäuben (Einheit auf Battlefield) / mich bereit machen / mir Ganking geben.',
    activated: [
      udyrAb(0, '2 damage to a unit at a battlefield.', [unitAtBf], c => { const u = c.tc('unit')[0]; if (u && isBfZone(u.zone)) c.damage(u, 2); }),
      udyrAb(1, 'Stun a unit at a battlefield.', [unitAtBf], c => { const u = c.tc('unit')[0]; if (u && isBfZone(u.zone)) c.E.stunCard(c.state, u, c.controller); }),
      udyrAb(2, 'Ready me.', [], c => { ready(c, c.card); }),
      udyrAb(3, 'Give me Ganking (turn).', [], c => { if (c.card) c.E.addMod(c.card, { keywords: ['Ganking'], until: 'endOfTurn' }); })] });
  define('ogn-158', { textDe: 'Shield 3, Tank. Wenn ein Gegner sich auf ein anderes Battlefield als meines bewegt: ziehe 1.',
    triggers: [{ on: 'movedGroup', who: 'opp', text: 'Enemy moves to another battlefield: Draw 1 (once per move).', condition: c => isBfZone(c.ev.to) && !!c.card && c.ev.to !== c.card.zone,
      resolve(c) { c.draw(1); } }] });
  define('ogn-160', { textDe: 'Am Ende deines Zuges: decke Karten oben vom Deck auf, bis eine Einheit kommt; verbanne sie und spiele sie ohne Kosten, der Rest wird recycelt.',
    triggers: [{ on: 'endOfTurn', text: 'End of turn: reveal a unit, play it for free, recycle the rest.', resolve(c) {
      const rest = []; let found = null;
      for (const x of c.me.deck) { if (defs[x.defId].type === 'unit') { found = x; break; } rest.push(x); }
      if (found) c.E.banish(c.state, found);
      c.E.announceReveal(c.state, c.controller, rest.concat(found ? [found] : []), 'deck');
      for (const x of rest) c.E.recycleCard(c.state, x);
      if (found && c.canPlay(found, { ignoreEnergy: true, ignorePower: true })) c.playFree(found, { ignoreEnergy: true, ignorePower: true });
    } }] });
  define('ogn-161', { textDe: 'Deflect. Du darfst mich auf ein besetztes gegnerisches Battlefield spielen.', playEnemyBf: true });
  define('ogn-162', { textDe: 'Accelerate, Ganking. Das erste Mal, dass ich mich pro Zug bewege: du darfst etwas anderes Erschöpftes bereit machen.',
    triggers: [{ on: 'move', text: 'First move: ready something else?', condition: c => c.ev.moves === 1,
      steps: [c => {
        const me = c.controller, st = c.state, cands = H.mine(c).filter(u => u.exhausted && u.id !== c.cardId).concat(c.me.base.filter(x => defs[x.defId].type === 'gear' && x.exhausted), c.me.runes.filter(r => r.exhausted), c.me.legend && c.me.legend.exhausted ? [c.me.legend] : []);
        if (cands.length) c.askCards({ key: 'r', prompt: 'Miss Fortune: what do you ready? (No choice = nothing)', candidates: ids(cands), min: 0, max: 1 });
      }, c => { const x = c.E.getCard(c.state, (c.mem.r || [])[0]); if (x && x.exhausted) ready(c, x); }] }] });
  define('ogn-163', { textDe: 'Erschöpfen, Reaction: +1 Power.', activated: [{ text: 'Exhaust: +1 Power.', timing: 'reaction', cost: { exhaust: true }, mana: { power: 1 } }] });
  define('ogn-164', { textDe: 'Wenn ich gespielt werde und wenn ich erobere: buffe mich. Buff ausgeben: +4 Macht in diesem Zug.',
    triggers: [{ on: 'play', text: 'Played: Buff me.', resolve(c) { buff(c, c.card); } },
      { on: 'conquer', who: 'self', text: 'Conquered: Buff me.', resolve(c) { buff(c, c.card); } }],
    activated: [{ text: 'Spend a Buff: +4 Might (turn).', cost: { spendBuff: true }, resolve(c) { if (c.card) c.E.addMod(c.card, { might: 4, until: 'endOfTurn' }); } }] });

  // ogn-144 Spoils of War: kostet 2 weniger, wenn in diesem Zug eine gegnerische Einheit gestorben ist (Zug-Flag 'died:<Spieler>').
  define('ogn-144', { textDe: 'Reaction. Ist in diesem Zug eine gegnerische Einheit gestorben, kostet dies 2 weniger. Ziehe 2.',
    costMod: c => (c.E.foes(c.state, c.controller).some(o => c.E.turnFlag(c.state, 'died:' + o)) ? { energy: -2 } : null), resolve(c) { c.draw(2); } });
})(typeof globalThis !== 'undefined' ? globalThis : this);

