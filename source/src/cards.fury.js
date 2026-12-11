(function (root) { const RB = root.RB = root.RB || {};
  // Karten der Domaene Fury (Origins). Phase B: jede Karte mit RB.Cards.define('ogn-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und
  // Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md. Offene Karten: node tools/todo-cards.js Fury
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;

  // ---- REFERENZKARTEN (Phase A): Gear, Mana, Kostenmodifikator, Legion, Accelerate, "When I conquer" ----
  // Iron Ballista: Gear, kommt erschoepft ins Spiel, aktivierte Faehigkeit mit Ziel (laeuft ueber die Kette).
  define('ogn-017', { entersExhausted: true, textDe: 'Kommt erschöpft ins Spiel. Erschöpfen: 2 Schaden an eine Einheit auf einem Battlefield.',
    activated: [{ text: 'Exhaust: 2 damage to a unit at a battlefield.', cost: { exhaust: true }, targets: [unitAtBf], resolve(c) { const u = c.tc('unit')[0]; if (u) c.damage(u, 2); } }] });
  // Seal of Rage: Mana-Faehigkeit ([T]: [Reaction] - [Add] [C]); wird beim Bezahlen automatisch benutzt und kann nicht auf die Kette.
  define('ogn-040', { textDe: 'Erschöpfen, Reaction: +1 Power (Fury).', activated: [{ text: 'Exhaust: +1 Power.', timing: 'reaction', cost: { exhaust: true }, mana: { power: 1 } }] });
  // Noxus Hopeful: Legion-Kostenreduktion ueber costMod (c.legion: in diesem Zug wurde schon eine Karte gespielt).
  define('ogn-012', { textDe: 'Legion: Ich koste 2 weniger.', costMod: c => (c.legion ? { energy: -2 } : null) });
  // Kai'Sa, Survivor: Accelerate (aus dem Text); "Wenn ich erobere" braucht who:'self' (default for conquer is 'you').
  define('ogn-039', { textDe: 'Accelerate. Wenn ich erobere: ziehe 1.', triggers: [{ on: 'conquer', who: 'self', text: 'I conquer: Draw 1.', resolve(c) { c.draw(1); } }] });

  // ================= Phase B: Fury =================
  const hereEnemies = c => (c.card ? c.E.unitsAtZone(c.state, c.card.zone).filter(u => u.controller !== c.controller) : []);
  const othersPlayed = c => c.me.playedThisTurn - (c.card && c.card.playedTurn === c.state.turn ? 1 : 0) >= 1;
  const discardN = (n, key) => [c => { const k = Math.min(n, c.me.hand.length); if (k) c.askCards({ key, prompt: 'Choose ' + k + ' hand card(s) to discard.', candidates: ids(c.me.hand), min: k, max: k }); },
    c => { for (const id of (c.mem[key] || [])) c.E.discard(c.state, c.controller, id); }];
  const dmgSpell = (n, extra) => ({ keywords: { Action: true }, targets: [unitAtBf], resolve(c) { const u = c.tc('unit')[0]; if (u) { c.damage(u, n); if (extra) extra(c); } } });

  define('ogn-001', { textDe: 'Accelerate: für 1 Energie + 1 Power extra kommt sie bereit ins Spiel.' });
  define('ogn-002', { textDe: 'Beim Spielen darfst du als Zusatzkosten 1 Karte abwerfen; dann kostet sie 2 weniger.',
    targets: [{ key: 'disc', cost: true, costAction: 'discard', reduce: 2, prompt: 'Additional cost: discard a card from hand (cost -2)? (optional)', min: 0, max: 1, cand: c => ids(c.me.hand).filter(id => id !== c.cardId) }] });
  define('ogn-003', { textDe: 'Assault 2. Wenn du sie spielst: wirf 1 Karte ab.', triggers: [{ on: 'play', text: 'Discard 1 card.', steps: discardN(1, 'd') }] });
  define('ogn-004', { textDe: 'Action: Eine Einheit erhält in diesem Zug Assault 3.', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.addMod(u, { keywords: ['Assault 3'], until: 'endOfTurn' }); } });
  define('ogn-006', { textDe: 'Wirfst du sie ab, darfst du 1 Power (C) bezahlen, um sie zu spielen.',
    triggers: [{ on: 'discard', text: 'Discarded: pay [C] to play it?', steps: [
      c => { if (c.card && c.card.zone === 'trash' && c.canPay({ power: 1, domains: ['Fury'] })) c.askMay({ key: 'p', prompt: 'Flame Chompers: pay 1 Fury Power to play it?' }); },
      c => { const k = c.card; if (!c.yes('p') || !k || k.zone !== 'trash') return;
        const o = { ignoreEnergy: true, ignorePower: true, to: 'base' };
        if (!c.canPlay(k, o) || !c.pay({ power: 1, domains: ['Fury'] })) return; c.playFree(k, o); }] }] });
  define('ogn-008', { textDe: 'Action: Wirf 1 Karte ab. Verursache ihre Energiekosten als Schaden an einer Einheit auf einem Battlefield.', targets: [unitAtBf],
    steps: [c => { if (c.me.hand.length) c.askCards({ key: 'd', prompt: 'Discard 1 card (Energy cost = damage).', candidates: ids(c.me.hand), min: 1, max: 1 }); },
      c => { const id = (c.mem.d || [])[0], k = id && c.E.getCard(c.state, id); if (!k) return; const n = defs[k.defId].energy || 0;
        if (c.E.discard(c.state, c.controller, id)) { const u = c.tc('unit')[0]; if (u && n > 0) c.damage(u, n); } }] });
  define('ogn-009', Object.assign({ textDe: 'Action: 3 Schaden an eine Einheit auf einem Battlefield.' }, dmgSpell(3)));
  define('ogn-010', { textDe: 'Accelerate: für 1 Energie + 1 Power extra kommt sie bereit ins Spiel.' });
  define('ogn-011', { textDe: 'Andere eigene Einheiten kommen bereit ins Spiel.',
    enterReadyAura: (state, src, card) => src.controller === card.controller && ['unit', 'token'].indexOf(defs[card.defId].type) >= 0 });
  define('ogn-014', { textDe: 'Action: Kostet so viel Energie weniger wie die höchste Macht deiner Einheiten. 5 Schaden an eine Einheit auf einem Battlefield.',
    costMod: c => { const ms = c.E.unitsOnBoard(c.state).filter(u => u.controller === c.controller).map(u => c.E.getMight(c.state, u)); return ms.length ? { energy: -Math.max(0, ...ms) } : null; },
    targets: [unitAtBf], resolve(c) { const u = c.tc('unit')[0]; if (u) c.damage(u, 5); } });
  define('ogn-015', { textDe: 'Andere eigene Einheiten hier haben Assault.',
    grants: (state, src, t) => (t !== src && t.controller === src.controller && t.zone === src.zone && ['unit', 'token'].indexOf(defs[t.defId].type) >= 0 ? ['Assault'] : []) });
  define('ogn-016', { textDe: 'Legion: Wenn du sie spielst: eine Einheit erhält +2 Macht in diesem Zug.',
    triggers: [{ on: 'play', text: 'Legion: a unit gets +2 Might.', condition: c => !!c.ev.legion, targets: [unitAny(1)],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.addMod(u, { might: 2, until: 'endOfTurn' }); } }] });
  define('ogn-018', { textDe: 'Hidden-Karten deiner Gegner können hier nicht aufgedeckt werden.', blocksReveal: (state, src, bf) => src.zone === bf });
  define('ogn-019', { textDe: 'Hast du in diesem Zug eine Karte abgeworfen, habe ich Assault und Ganking.',
    grants: (state, src, t) => (t === src && (state.players[src.controller].discardedThisTurn || 0) > 0 ? ['Assault', 'Ganking'] : []) });
  define('ogn-020', { textDe: 'Legion: Wenn du sie spielst: wirf 2 Karten ab, dann ziehe 2.',
    triggers: [{ on: 'play', text: 'Legion: Discard 2, Draw 2.', condition: c => !!c.ev.legion, steps: discardN(2, 'd').concat([c => { c.draw(2); }]) }] });
  define('ogn-021', { textDe: 'Erschöpfen, Legion: Die nächste Einheit, die du in diesem Zug spielst, kommt bereit ins Spiel.',
    activated: [{ text: 'Legion: the next unit enters ready.', cost: { exhaust: true }, resolve(c) { if (othersPlayed(c)) { c.E.addPlMod(c.state, c.controller, { type: 'enterReady', next: true }); c.log('makes the next unit enter ready.'); } } }] });
  define('ogn-022', { textDe: 'Action: Töte alle Gear.', keywords: { Action: true }, resolve(c) { for (const g of c.E.gearOnBoard(c.state).slice()) c.E.kill(c.state, g); } });
  define('ogn-023', { textDe: 'Wirf 1 Karte ab, erschöpfen: Wähle eine eigene Einheit. Würde sie in diesem Zug das nächste Mal sterben, darfst du [C] zahlen: heile, erschöpfe sie und rufe sie zurück.',
    activated: [{ text: 'Discard, exhaust: protect a unit from its next death.', cost: { exhaust: true },
      targets: [{ key: 'disc', cost: true, costAction: 'discard', prompt: 'Cost: discard a card from hand.', min: 1, max: 1, cand: c => ids(c.me.hand) }, friendlyUnit],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.addMod(u, { replaceDeath: true, pay: 1, why: 'Unlicensed Armory', until: 'endOfTurn' }); } }] });
  define('ogn-024', Object.assign({ textDe: 'Action: 4 Schaden an eine Einheit auf einem Battlefield. Ziehe 1.' }, dmgSpell(4, c => c.draw(1))));
  define('ogn-025', { textDe: 'Action: Der Gegner deckt die oberste Karte seines Decks auf. Verbanne sie und spiele sie ohne Kosten. Recycle den Rest.',
    steps: [c => { const top = c.E.revealTop(c.state, c.oppIdx, 1)[0]; if (!top) return; c.mem.id = top.id; c.log('reveals ' + c.E.cardName(top) + ' from the opponent.'); },
      c => { const k = c.E.getCard(c.state, c.mem.id); if (!k || k.zone !== 'deck') return; c.E.banish(c.state, k);
        const o = { ignoreEnergy: true, ignorePower: true, to: 'base' }; if (c.canPlay(k, o)) c.playFree(k, o); }] });
  define('ogn-026', { textDe: 'Wenn du sie spielst: Gegner können in diesem Zug keine Karten spielen.',
    triggers: [{ on: 'play', text: 'Opponents cannot play cards.', resolve(c) { c.E.addPlMod(c.state, c.oppIdx, { type: 'noPlay' }); } }] });
  define('ogn-027', { textDe: 'Spielst du deine zweite Karte in einem Zug: +2 Macht in diesem Zug und mache mich bereit.',
    triggers: [{ on: 'played', text: 'Second card: +2 Might, ready.', condition: c => c.ev.n === 2, resolve(c) { if (c.card) { c.E.addMod(c.card, { might: 2, until: 'endOfTurn' }); c.card.exhausted = false; } } }] });
  define('ogn-028', { textDe: 'Meine Macht ist um deine Punkte erhöht.', mightMod: (state, src, t) => (t === src ? state.players[src.controller].points : 0) });
  // Falling Star: "Deal 3 to a unit. Deal 3 to a unit." (Kartentext in cards.data verkuerzt) - zwei getrennte Ziele, dieselbe Einheit darf zweimal gewaehlt werden
  define('ogn-029', { textDe: '3 Schaden an eine Einheit. 3 Schaden an eine Einheit.', targets: [Object.assign(unitAny(1, 'Falling Star: choose a unit (3 damage), 1/2.'), { key: 'u1' }), Object.assign(unitAny(1, 'Falling Star: choose a unit (3 damage), 2/2 (may be the same unit).'), { key: 'u2' })],
    resolve(c) { for (const k of ['u1', 'u2']) { const u = c.tc(k)[0]; if (u && c.E.isUnit(u) && u.zone !== 'trash') c.damage(u, 3); } } });
  define('ogn-030', { textDe: 'Accelerate, Assault 2. Wenn du sie spielst: wirf 2 Karten ab.', triggers: [{ on: 'play', text: 'Discard 2 cards.', steps: discardN(2, 'd') }] });
  define('ogn-031', { textDe: 'Wenn du sie spielst: Dein nächster Zauber in diesem Zug kostet 5 weniger.',
    triggers: [{ on: 'play', text: 'Next spell -5.', resolve(c) { c.E.addPlMod(c.state, c.controller, { type: 'spellDiscount', n: 5, next: true }); } }] });
  define('ogn-032', { textDe: 'Erschöpfen: Der nächste Zauber, den du in diesem Zug spielst, verursacht 1 Bonusschaden.',
    activated: [{ text: 'Next spell: +1 bonus damage.', cost: { exhaust: true }, resolve(c) { c.E.addPlMod(c.state, c.controller, { type: 'bonusDamageNext', n: 1 }); } }] });
  define('ogn-033', { textDe: 'Reaction: Wähle eine gegnerische Einheit. 6 Schaden, es sei denn, ihr Kontrolleur lässt dich 2 Karten ziehen.',
    targets: [{ key: 'unit', prompt: 'Choose an enemy unit.', min: 1, max: 1, cand: c => ids(enemy(c)) }],
    steps: [c => { if (c.tc('unit')[0]) c.askOption({ key: 'o', player: c.oppIdx, prompt: 'Shakedown: does the opponent let you draw 2 cards, or does the unit take 6 damage?', options: ['Opponent draws 2 cards', '6 damage to the unit'] }); },
      c => { const u = c.tc('unit')[0]; if (!u) return; if (c.mem.o === 0) c.draw(2); else c.damage(u, 6); }] });
  define('ogn-034', { textDe: 'Wenn ich nach einem Angriff erobere und du 5+ Überschussschaden zugewiesen hast: du punktest 1 Punkt.',
    triggers: [{ on: 'conquer', who: 'self', text: '5+ excess: 1 point.', condition: c => !!c.ev.attack && c.ev.excess >= 5, resolve(c) { c.E.addPoints(c.state, c.controller, 1, 'Tryndamere, Barbarian'); } }] });
  define('ogn-035', { textDe: 'Assault 3. Kontrolliert ein Gegner ein Battlefield, komme ich bereit ins Spiel. Wenn ich erobere: du darfst 1 Energie zahlen, um mich auf die Hand zu nehmen.',
    entersReady: (state, p) => state.battlefields.some(b => b.controller === 1 - p),
    triggers: [{ on: 'conquer', who: 'self', text: 'Conquer: pay 1 to return to hand?', steps: [
      c => { if (c.card && c.canPay({ energy: 1 })) c.askMay({ key: 'r', prompt: 'Vayne: pay 1 Energy and return to hand?' }); },
      c => { const k = c.card; if (c.yes('r') && k && k.zone !== 'hand' && c.pay({ energy: 1 })) { c.E.returnToHand(c.state, k); c.log('returns ' + c.E.cardName(k) + ' to hand.'); } }] }] });
  define('ogn-036', { textDe: 'Ganking. Recycle 1 aus deinem Trash: ich erhalte +1 Macht in diesem Zug.',
    activated: [{ text: 'Recycle 1 from your trash: +1 Might.', cost: { recycleTrash: 1 }, resolve(c) { if (c.card) c.E.addMod(c.card, { might: 1, until: 'endOfTurn' }); } }] });
  define('ogn-038', { textDe: 'Wenn du sie spielst: ziehe 1 Karte für jede deiner Mighty-Einheiten.',
    triggers: [{ on: 'play', text: 'Draw 1 for each Mighty unit.', resolve(c) { const n = friendly(c).filter(u => c.E.isMighty(c.state, u)).length; if (n) c.draw(n); } }] });
  define('ogn-041', { textDe: 'Deflect 2. Wenn ich angreife: 5 Schaden, beliebig auf gegnerische Einheiten hier verteilt.',
    triggers: [{ on: 'attack', text: 'Divide 5 damage among enemy units here.',
      targets: [{ key: 'units', prompt: 'Choose enemy units here (5 damage divided).', min: 1, max: 5, cand: c => ids(hereEnemies(c)) }],
      steps: [c => {
        const m = c.mem; const us = c.t('units'); if (m.i === undefined) { m.i = 0; m.left = 5; m.alloc = {}; }
        if (m.pend !== undefined) { m.alloc[us[m.i]] = m.pend + 1; m.left -= m.pend + 1; m.i++; m.pend = undefined; }
        if (m.i >= us.length) return;
        const rest = us.length - m.i - 1;
        if (rest === 0) { m.alloc[us[m.i]] = m.left; m.i++; return; }
        const mx = m.left - rest; if (mx <= 1) { m.alloc[us[m.i]] = 1; m.left -= 1; m.i++; return 'repeat'; }
        const u = c.E.getCard(c.state, us[m.i]); const opts = []; for (let k = 1; k <= mx; k++) opts.push(k + ' damage');
        c.askOption({ key: 'pend', prompt: 'How much damage to ' + c.E.cardName(u) + '?', options: opts }); return 'repeat';
      }, c => { for (const id in (c.mem.alloc || {})) { const u = c.E.getCard(c.state, id); if (u && u.zone !== 'trash') c.damage(u, c.mem.alloc[id]); } }] }] });

  // ogn-037 Immortal Phoenix: Trigger aus dem Trash; death-Ereignis traegt by ('spell'|'ability'|'combat'|'unit') und killer.
  define('ogn-037', { textDe: 'Assault 2. Wenn du eine Einheit mit einem Zauber tötest: du darfst [1][C] zahlen, um mich aus dem Trash zu spielen.',
    triggers: [{ on: 'death', who: 'any', zone: 'trash', text: 'Unit killed by a spell: pay [1][C] to play the Phoenix?',
      condition: c => !!c.card && c.card.zone === 'trash' && (c.ev.ctype === 'unit' || c.ev.ctype === 'token') && c.ev.by === 'spell' && c.ev.killer === c.controller && c.ev.cardId !== c.cardId && c.canPay({ energy: 1, power: 1, domains: ['Fury'] }),
      steps: [c => { if (c.card && c.card.zone === 'trash' && c.canPay({ energy: 1, power: 1, domains: ['Fury'] })) c.askMay({ key: 'p', prompt: 'Immortal Phoenix: pay 1 Energy and 1 Fury Power to play it from the trash?' }); },
        c => { const k = c.card, o = { ignoreEnergy: true, ignorePower: true, to: 'base' };
          if (!c.yes('p') || !k || k.zone !== 'trash' || !c.canPlay(k, o) || !c.pay({ energy: 1, power: 1, domains: ['Fury'] })) return; c.playFree(k, o); }] }] });
})(typeof globalThis !== 'undefined' ? globalThis : this);

