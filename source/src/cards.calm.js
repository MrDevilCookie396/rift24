(function (root) { const RB = root.RB = root.RB || {};
  // Karten der Domaene Calm (Origins). Phase B: jede Karte mit RB.Cards.define('ogn-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und
  // Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md. Offene Karten: node tools/todo-cards.js Calm
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;

  // ---- REFERENZKARTEN (Phase A): Counter, Hidden-Zauber mit Keyword-Mods, statische Schluesselwort-Verleihung ----
  // Wind Wall: Reaction, kontert einen Zauber auf der Kette (Ziel = Zauber-Karte auf der Kette).
  define('ogn-064', { textDe: 'Reaction: Kontere einen Zauber.',
    targets: [{ key: 'spell', prompt: 'Choose a spell on the chain.', min: 1, max: 1, cand: c => c.E.spellItems(c.state).map(it => it.cardId) }],
    resolve(c) { const id = c.t('spell')[0]; if (id) c.E.counterSpell(c.state, id); } });
  // Block: Hidden + Action (aus dem Text). Keyword-Mods mit Wert: 'Shield 3'.
  define('ogn-057', { textDe: 'Hidden. Action: Eine Einheit erhält in diesem Zug Shield 3 und Tank.', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.addMod(u, { keywords: ['Shield 3', 'Tank'], until: 'endOfTurn' }); } });
  // Taric, Protector: eigene Schluesselwoerter (Shield, Tank) aus dem Text + grants: andere eigene Einheiten am selben Ort haben Shield.
  define('ogn-074', { textDe: 'Shield, Tank. Andere eigene Einheiten hier haben Shield.',
    grants: (state, src, t) => (t !== src && RB.ally(t.controller, src.controller) && t.zone === src.zone && (defs[t.defId].type === 'unit' || defs[t.defId].type === 'token') ? ['Shield'] : []) });

  // ================= Phase B: Calm =================
  const isUnitC = c => c && (defs[c.defId].type === 'unit' || defs[c.defId].type === 'token');
  const hasPoro = c => friendly(c).some(u => RB.Engine._.E.cardTags(null, u).indexOf('Poro') >= 0);
  const enemyHere = c => (c.card ? ids(c.E.unitsAtZone(c.state, c.card.zone).filter(u => RB.foe(u.controller, c.controller))) : []);
  const oppNear = (state, p) => state.players[(p + 1) % state.players.length].points >= RB.Engine._.E.winScore(state) - 3;
  const aloneFlag = (state, u, flag) => { const b = state.battlefields.find(x => x.id === u.zone); return !!b && b.units.filter(x => RB.ally(x.controller, u.controller) && x[flag]).length === 1; };
  const gearTargets = c => ids(c.E.gearOnBoard(c.state));

  const charmDests = (c, u) => ['base'].concat(c.state.battlefields.map(b => b.id)).filter(l => l !== u.zone && (l !== 'base' || !c.E.blocksMoveToBase(c.state, u)));
  define('ogn-043', { textDe: 'Bewege eine gegnerische Einheit (du wählst beim Spielen das Ziel: Basis oder Battlefield).',
    targets: [H.unitWithDest({ key: 'unit', prompt: 'Choose an enemy unit.', min: 1, max: 1, cand: c => ids(enemy(c)) }, charmDests), H.pickDest('unit', charmDests, { prompt: 'Where should the unit be moved?' })],
    steps: [c => { const u = c.tc('unit')[0], l = (c.choices._dest || [])[0]; if (u && l && charmDests(c, u).indexOf(l) >= 0) c.E.moveUnit(c.state, u, l, { effect: true }); }] });

  define('ogn-044', { textDe: 'Du darfst zusätzlich [C] zahlen. Wenn du mich spielst und es bezahlt hast: ziehe 1 Karte.', extraCost: { power: 1 },
    triggers: [{ on: 'play', text: 'Additional cost paid: Draw 1.', condition: c => !!c.paid, resolve(c) { if (c.paid) c.draw(1); } }] });

  define('ogn-045', { textDe: 'Reaction: Kontere einen Zauber, der höchstens 4 Energie und höchstens 1 Power kostet.',
    targets: [{ key: 'spell', prompt: 'Choose a spell (cost at most 4 Energy and at most 1 Power).', min: 1, max: 1,
      cand: c => c.E.spellItems(c.state).filter(it => it.cardId !== c.cardId && (defs[it.card.defId].energy || 0) <= 4 && (defs[it.card.defId].power || 0) <= 1).map(it => it.cardId) }],
    resolve(c) { const id = c.t('spell')[0]; if (id) c.E.counterSpell(c.state, id); } });

  define('ogn-047', { textDe: 'Kostet 2 weniger, wenn ein Gegner höchstens 3 Punkte vom Siegpunktstand entfernt ist. Ziehe 1 und channele 1 Rune erschöpft.',
    costMod: c => (c.state.players[c.oppIdx].points >= c.E.winScore(c.state) - 3 ? { energy: -2 } : null),
    resolve(c) { c.draw(1); c.E.channel(c.state, c.controller, 1, true); } });

  define('ogn-050', { textDe: 'Action: Betäube eine Einheit.', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.stunCard(c.state, u, c.controller); } });

  define('ogn-051', { textDe: 'Wenn du mich spielst: betäube eine Einheit.',
    triggers: [{ on: 'play', text: 'Stun a unit.', targets: [unitAny(1)],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.stunCard(c.state, u, c.controller); } }] });

  define('ogn-053', { textDe: 'Hidden, Action: Buffe eine eigene Einheit. Buffs geben eigenen Einheiten in diesem Zug zusätzlich +1 Macht.', targets: [friendlyUnit],
    resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.buffCard(c.state, u, c.controller); c.E.addPlMod(c.state, c.controller, { type: 'buffBonus', n: 1 }); } });

  define('ogn-054', { textDe: 'Shield, Tank.' });

  define('ogn-056', { textDe: 'Wenn ich erobere: du darfst ein Gear töten. Wenn du das tust, buffe mich.',
    triggers: [{ on: 'conquer', who: 'self', text: 'Kill a gear (optional), then Buff me.',
      targets: [{ key: 'gear', prompt: 'Choose a gear to kill (optional).', min: 0, max: 1, cand: gearTargets }],
      resolve(c) { const g = c.tc('gear')[0]; if (!g) return; c.E.kill(c.state, g); if (c.card) c.E.buffCard(c.state, c.card, c.controller); } }] });

  define('ogn-058', { textDe: 'Reaction: Eine Einheit erhält +2 Macht in diesem Zug. Ziehe 1.', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.addMod(u, { might: 2, until: 'endOfTurn' }); c.draw(1); } });

  define('ogn-059', { textDe: 'Wenn du eine gegnerische Einheit betäubst: mache mich bereit und gib mir +1 Macht in diesem Zug.',
    triggers: [{ on: 'stun', text: 'Ready me, +1 Might.', condition: c => c.ev.targetCtrl !== c.controller,
      resolve(c) { if (!c.card) return; c.E.readyCard(c.state, c.card, c.controller); c.E.addMod(c.card, { might: 1, until: 'endOfTurn' }); } }] });

  const maskTrig = (on, flag) => ({ on, who: 'you', text: 'Alone: +1 Might this turn.',
    condition: c => { const u = c.E.getCard(c.state, c.ev.cardId); return !!u && RB.ally(u.controller, c.controller) && aloneFlag(c.state, u, flag); },
    resolve(c) { const u = c.E.getCard(c.state, c.ev.cardId); if (u && u.zone !== 'base') c.E.addMod(u, { might: 1, until: 'endOfTurn' }); } });
  define('ogn-060', { textDe: 'Wenn eine eigene Einheit allein angreift oder verteidigt: sie erhält +1 Macht in diesem Zug.',
    triggers: [maskTrig('attack', 'attacking'), maskTrig('defend', 'defending')] });

  define('ogn-061', { textDe: 'Wenn du mich spielst und eine Poro kontrollierst: buffe mich und ziehe 1.',
    triggers: [{ on: 'play', text: 'You control a Poro: Buff me, Draw 1.', condition: hasPoro,
      resolve(c) { if (!hasPoro(c)) return; if (c.card) c.E.buffCard(c.state, c.card, c.controller); c.draw(1); } }] });

  define('ogn-062', { textDe: 'Sieh dir die obersten 5 Karten deines Decks an. Du darfst eine Einheit verbannen und sie spielen (5 Energie billiger). Recycle den Rest.',
    steps: [c => {
      const top = c.E.lookTop(c.state, c.controller, 5); c.mem.all = ids(top); if (!top.length) return;
      const cands = top.filter(x => defs[x.defId].type === 'unit' && c.canPlay(x, { reduceEnergy: 5 })).map(x => x.id);
      c.askCards({ key: 'pick', prompt: 'Reinforce: choose a unit to banish and play (optional). The rest is recycled.', candidates: cands, min: 0, max: 1, cards: top.map(x => ({ id: x.id, defId: x.defId })) });
    }, c => {
      const pick = (c.mem.pick || [])[0]; c.mem.pickId = pick || null;
      for (const id of c.mem.all || []) { if (id === pick) continue; const x = c.E.getCard(c.state, id); if (x && x.zone === 'deck') c.E.recycleCard(c.state, x); }
      const u = pick && c.E.getCard(c.state, pick); if (!u) return;
      c.E.banish(c.state, u);
    }, c => {
      const u = c.mem.pickId && c.E.getCard(c.state, c.mem.pickId); if (!u || u.zone !== 'banished') return;
      c.playFree(u, { reduceEnergy: 5 });
    }] });

  define('ogn-063', { textDe: 'Wenn du dies spielst: buffe eine eigene Einheit. Eigene gebuffte Einheiten haben Deflect.',
    triggers: [{ on: 'play', text: 'Buff a friendly unit.', targets: [friendlyUnit], resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.buffCard(c.state, u, c.controller); } }],
    grants: (state, src, t) => (RB.ally(t.controller, src.controller) && t.buffed && isUnitC(t) && !defs[t.defId].keywords.Deflect ? ['Deflect'] : []) });

  define('ogn-065', { textDe: 'Solange ich gebufft bin, habe ich zusätzlich +1 Macht.',
    mightMod: (state, src, t) => (t === src && t.buffed ? 1 : 0) });

  define('ogn-066', { textDe: 'Wenn ich halte: du punktest 1 Punkt.',
    triggers: [{ on: 'hold', who: 'self', text: 'Hold: 1 point.', resolve(c) { c.E.addPoints(c.state, c.controller, 1, 'Ahri, Alluring'); } }] });

  define('ogn-067', { textDe: 'Tank. Wenn du mich auf ein Battlefield spielst: du darfst eine gegnerische Einheit hierher bewegen. Wenn ich halte: auf die Hand ihres Besitzers.',
    triggers: [{ on: 'play', text: 'Move an enemy unit here (optional).', condition: c => !!c.card && c.card.zone !== 'base' && c.ev.to !== 'base',
      targets: [{ key: 'unit', prompt: 'Move an enemy unit here (optional).', min: 0, max: 1, cand: c => (c.card && c.card.zone !== 'base') ? ids(enemy(c).filter(u => u.zone !== c.card.zone)) : [] }],
      resolve(c) { const u = c.tc('unit')[0]; if (u && c.card && c.card.zone !== 'base') c.E.moveUnit(c.state, u, c.card.zone, { effect: true }); } },
    { on: 'hold', who: 'self', text: 'Hold: return to hand.', resolve(c) { if (c.card) c.E.returnToHand(c.state, c.card); } }] });

  define('ogn-068', { textDe: 'Muss zuletzt Kampfschaden erhalten. Erschöpfen: verursache Schaden in Höhe meiner Macht an eine Einheit auf einem Battlefield (nur, solange ich auf einem Battlefield bin).', assignLast: true,
    activated: [{ text: 'Exhaust: deal damage equal to my Might to a unit at a battlefield.', cost: { exhaust: true }, condition: c => !!c.card && c.card.zone !== 'base',
      targets: [unitAtBf],
      resolve(c) { const u = c.tc('unit')[0]; if (u && c.card && c.card.zone !== 'base') c.damage(u, Math.max(0, c.E.getMight(c.state, c.card))); } }] });

  define('ogn-069', { textDe: 'Action: Verdopple die Macht einer eigenen Einheit in diesem Zug. Sie erhält Temporary.', targets: [friendlyUnit],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; c.E.addMod(u, { might: Math.max(0, c.E.getMight(c.state, u)), until: 'endOfTurn' }); c.E.addMod(u, { keywords: ['Temporary'], until: 'permanent' }); } });

  define('ogn-070', { textDe: 'Solange ich auf einem Battlefield bin: Gegner spielen Einheiten nur in ihre Basis; Zauber und Fähigkeiten können gegnerische Einheiten und Gear nicht bereit machen.',
    playRestrict: (state, src, p, card, to) => src.zone !== 'base' && to !== 'base',
    cantReady: (state, src, card, by) => src.zone !== 'base' && RB.foe(card.controller, src.controller) });

  define('ogn-071', { textDe: 'Jeder andere Spieler wählt Karten oder Runen. Karten: du und er ziehen 1. Runen: du und er channeln 1 Rune erschöpft.',
    steps: [].concat(...[1, 2, 3].map(k => [c => { if (k < c.state.players.length) c.askOption({ key: k === 1 ? 'ch' : 'ch' + k, player: (c.controller + k) % c.state.players.length, prompt: 'Party Favors: Cards (both draw 1) or Runes (both channel 1 exhausted)?', options: ['Cards', 'Runes'] }); },
      c => { if (k >= c.state.players.length) return; const o = (c.controller + k) % c.state.players.length; if (c.mem[k === 1 ? 'ch' : 'ch' + k] === 0) { c.draw(1); c.E.draw(c.state, o, 1); } else { c.E.channel(c.state, c.controller, 1, true); c.E.channel(c.state, o, 1, true); } }])) });

  define('ogn-073', { textDe: 'Am Ende deines Zuges, wenn ich auf einem Battlefield bin: mache bis zu 4 eigene Runen bereit.',
    triggers: [{ on: 'endOfTurn', text: 'Ready up to 4 Runes.', condition: c => !!c.card && c.card.zone !== 'base',
      resolve(c) { if (!c.card || c.card.zone === 'base') return; let n = 0; for (const r of c.me.runes) if (n < 4 && r.exhausted) { r.exhausted = false; n++; } c.log('readies ' + n + ' rune(s) (Sona, Harmonious).'); } }] });

  define('ogn-075', { textDe: 'Accelerate. Deathknell: channele 2 Runen erschöpft und ziehe 1.',
    triggers: [{ on: 'death', deathknell: true, text: 'Deathknell: Channel 2 Runes exhausted, Draw 1.', resolve(c) { c.E.channel(c.state, c.controller, 2, true); c.draw(1); } }] });

  define('ogn-076', { textDe: 'Wenn ich angreife: verursache Schaden in Höhe meiner Macht an eine gegnerische Einheit hier.',
    triggers: [{ on: 'attack', text: 'Deal damage equal to my Might to an enemy unit here.', targets: [{ key: 'unit', prompt: 'Choose an enemy unit here.', min: 1, max: 1, cand: enemyHere }],
      resolve(c) { const u = c.tc('unit')[0]; if (u && c.card) c.damage(u, Math.max(0, c.E.getMight(c.state, c.card))); } }] });

  define('ogn-077', { textDe: 'Hidden. Würde eine eigene Einheit sterben: töte stattdessen dies. Heile die Einheit, erschöpfe sie und rufe sie zurück.',
    replaceDeath(state, src, card) {
      if (src.zone !== 'base' || RB.foe(src.controller, card.controller)) return false;
      const E = RB.Engine._.E; E.kill(state, src); E.saveFromDeath(state, card, "Zhonya's Hourglass"); return true;
    } });

  define('ogn-078', { textDe: 'Shield. Erschöpfen: buffe mich. Ich kann beliebig viele Buffs haben.', multiBuff: true,
    activated: [{ text: 'Exhaust: Buff me.', cost: { exhaust: true }, resolve(c) { if (c.card) c.E.buffCard(c.state, c.card, c.controller); } }] });

  define('ogn-079', { textDe: 'Ich komme bereit, wenn ein Gegner höchstens 3 Punkte vom Sieg entfernt ist. Betäubte gegnerische Einheiten hier haben -8 Macht (min. 1).',
    entersReady: (state, p, card) => oppNear(state, p),
    mightMod: (state, src, t) => (t.stunned && RB.foe(t.controller, src.controller) && t.zone === src.zone && src.zone !== 'base' ? { delta: -8, floor: 1 } : 0) });

  // Mystic Reversal: Kontrolle uebernehmen; du darfst fuer den Zauber neue Ziele waehlen (je Ziel-Spec ein Schritt).
  define('ogn-080', { textDe: 'Reaction: Übernimm die Kontrolle über einen Zauber. Du darfst neue Wahlen für ihn treffen.',
    targets: [{ key: 'spell', prompt: 'Choose a spell on the chain.', min: 1, max: 1, cand: c => c.E.spellItems(c.state).filter(it => it.cardId !== c.cardId).map(it => it.cardId) }],
    steps: [c => { const id = c.t('spell')[0]; if (id && c.E.gainControlOfSpell(c.state, id, c.controller)) { c.mem.sid = id; if (c.E.chainSpecs(c.state, id).length) c.askMay({ key: 'nc', prompt: 'Make new choices (targets) for the spell you took over?' }); } },
      c => {
        if (c.mem.nc !== 0 || !c.mem.sid) return;
        const specs = c.E.chainSpecs(c.state, c.mem.sid), i = c.mem.i || 0; if (i >= specs.length) return;
        const sp = specs[i], key = 'n' + i;
        if (c.mem[key] === undefined) {
          const cands = c.E.chainSpecCands(c.state, c.mem.sid, sp);
          c.askCards({ key, prompt: 'New choice for ' + (sp.prompt || 'the spell'), candidates: cands, min: Math.min(sp.min, cands.length), max: Math.max(1, sp.max) });
          return 'repeat';
        }
        c.E.setChainChoice(c.state, c.mem.sid, sp.key, c.mem[key]); c.mem.i = i + 1; return 'repeat';
      }] });

  define('ogn-081', { textDe: 'Erschöpfen, Reaction: füge [C] hinzu.',
    activated: [{ text: 'Exhaust: +1 Calm Power.', timing: 'reaction', cost: { exhaust: true }, mana: { power: 1, domain: 'Calm' } }] });

  define('ogn-082', { textDe: 'Wenn du mich spielst: eine Einheit erhält +8 Macht in diesem Zug.',
    triggers: [{ on: 'play', text: 'A unit: +8 Might.', targets: [unitAny(1)], resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.addMod(u, { might: 8, until: 'endOfTurn' }); } }] });

  // ogn-072 Solari Shrine: death-Ereignis traegt killer (Spieler) und stunned.
  define('ogn-072', { textDe: 'Wenn du eine betäubte gegnerische Einheit tötest: du darfst dies erschöpfen, um 1 Karte zu ziehen.',
    triggers: [{ on: 'death', who: 'any', text: 'Stunned enemy unit killed: exhaust to draw?',
      condition: c => !!c.card && !c.card.exhausted && (c.ev.ctype === 'unit' || c.ev.ctype === 'token') && !!c.ev.stunned && c.ev.killer === c.controller && c.ev.player !== c.controller,
      steps: [c => { if (c.card && !c.card.exhausted) c.askMay({ key: 'm', prompt: 'Exhaust Solari Shrine to draw 1 card?' }); },
        c => { if (c.yes('m') && c.card && !c.card.exhausted) { c.card.exhausted = true; c.draw(1); } }] }] });
})(typeof globalThis !== 'undefined' ? globalThis : this);

