(function (root) { const RB = root.RB = root.RB || {};
  // Radiance (RAD), Gruppe order. Jede Karte mit RB.Cards.define('rad-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md ("Radiance") und docs/AGENT_BRIEF_CARDS.md.
  // [Deploy], [Disarm N] und [Show Off] liest cards.js aus dem Kartentext (Beweis-Karten: cards.rad.core.js). Typ-Korrekturen der Rohdaten: docs/RULES_RAD.md, per define(code, { type: ... }).
  // Offene Karten: node tools/todo-cards.js RAD <Gruppe>   (Engine-Wuensche: test/requests/rad.order.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;
  const nm = (c, u) => c.E.cardName(u);
  const onBoard = (c, u) => !!u && (u.zone === 'base' || /^bf/.test(u.zone));
  const isBf = z => /^bf/.test(z);
  const exhaustedOthers = (state, src) => EE().unitsOnBoard(state).filter(u => u.controller === src.controller && u.id !== src.id && u.exhausted).length;
  const orderC = (n) => ({ power: n || 1, domains: ['Order'] });   // [C] einer Order-Karte

  // ---- Zauber
  // Supernova (Typ-Korrektur: Zauber): 10 Schaden an eine Einheit, ziehe 2.
  define('rad-059', { type: 'spell', textDe: 'Füge einer Einheit 10 Schaden zu. Ziehe 2 Karten.', targets: [H.unitAny(1, 'Supernova: choose a unit (10 damage).')],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.damage(u, 10); c.log('deals ' + nm(c, u) + ' 10 damage.'); } c.draw(2); c.log('draws 2 cards.'); } });
  // For Demacia!: Wähle ein Battlefield. Eigene Einheiten dort erhalten Shield 2 in diesem Zug.
  define('rad-117', { textDe: 'Reaction. Wähle ein Battlefield. Eigene Einheiten dort erhalten Shield 2 in diesem Zug.',
    targets: [H.pickBf({ prompt: 'For Demacia!: at which battlefield do your units get Shield 2?', verb: 'Shield 2 at' })],
    steps: [
      c => { const bf = c.bfPick('bf'); if (!bf) return; const us = c.E.unitsAtZone(c.state, bf).filter(u => u.controller === c.controller);
        for (const u of us) c.E.addMod(u, { keywords: ['Shield 2'], until: 'endOfTurn' }); c.log('gives ' + us.length + ' unit(s) at ' + c.E.bfName(c.state, bf) + ' Shield 2 (this turn).'); }] });
  // Remember the Fallen: Spiele bis zu 3 Einheiten und/oder Gear aus deinem Trash (Energie <= 3, Power <= [A]), ohne Kosten.
  const rtfOk = (c, id) => { const x = c.E.getCard(c.state, id); if (!x || x.zone !== 'trash' || x.owner !== c.controller) return false; const d = defs[x.defId];
    return (d.type === 'unit' || d.type === 'gear') && (d.energy || 0) <= 3 && (d.power || 0) <= 1; };
  const rtfOpts = to => ({ to, ignoreEnergy: true, ignorePower: true });
  define('rad-135', { textDe: 'Spiele bis zu 3 Einheiten und/oder Gear aus deinem Trash (Energiekosten höchstens 3, Powerkosten höchstens [A]); ihre Kosten werden ignoriert.',
    steps: [c => { const cand = c.me.trash.filter(x => rtfOk(c, x.id)).map(x => x.id);
        c.askCards({ key: 'pick', prompt: 'Remember the Fallen: choose up to 3 units and/or gear from your trash.', candidates: cand, min: 0, max: 3, cards: cand.map(id => ({ id, defId: c.E.getCard(c.state, id).defId })) }); },
      c => { c.mem.dep = [];
        for (const id of c.mem.pick || []) { const x = c.E.getCard(c.state, id); if (!x || x.zone !== 'trash') continue;
          if (defs[x.defId].keywords.Deploy) { c.mem.dep.push(id); continue; }
          if (c.canPlay(x, rtfOpts('base'))) { c.playFree(x, rtfOpts('base')); c.log('plays ' + nm(c, x) + ' from the trash.'); } }
        const nextDep = () => { while (c.mem.dep.length) { const x = c.E.getCard(c.state, c.mem.dep[0]); const cands = x ? c.state.battlefields.map(b => b.id).filter(b => c.canPlay(x, rtfOpts(b))) : [];
          if (cands.length) { c.askBf({ key: 'bf', prompt: 'Remember the Fallen: ' + nm(c, x) + ' to which Battlefield?', candidates: cands }); return true; } c.mem.dep.shift(); } return false; };
        nextDep(); },
      c => { if (!c.mem.dep.length) return; const id = c.mem.dep.shift(), x = c.E.getCard(c.state, id), bf = c.bfPick('bf');
        if (x && bf && x.zone === 'trash' && c.canPlay(x, rtfOpts(bf))) { c.playFree(x, rtfOpts(bf)); c.log('plays ' + nm(c, x) + ' from the trash to ' + c.E.bfName(c.state, bf) + '.'); }
        while (c.mem.dep.length) { const y = c.E.getCard(c.state, c.mem.dep[0]); const cands = y ? c.state.battlefields.map(b => b.id).filter(b => c.canPlay(y, rtfOpts(b))) : [];
          if (cands.length) { c.askBf({ key: 'bf', prompt: 'Remember the Fallen: ' + nm(c, y) + ' to which Battlefield?', candidates: cands }); return 'repeat'; } c.mem.dep.shift(); } }] });

  // ---- Gear
  // Nazuman Ntofo: Equip [1] (Equip-Faehigkeit kommt aus dem Rohtext).
  define('rad-071', { textDe: 'Equip [1].' });
  // Concert Poster: Wenn du dies spielst oder hier eroberst, darfst du [1] bezahlen, um einen 1-Macht-Recruit-Token in deine Basis zu spielen.
  const posterSteps = [c => { if (c.canPay({ energy: 1 })) c.askMay({ key: 'm', prompt: 'Concert Poster: pay [1] to play a Recruit token to your base?' }); },
    c => { if (c.yes('m') && c.pay({ energy: 1 })) { c.E.createToken(c.state, c.controller, 'recruit', 'base', { played: true }); c.log('pays [1] and plays a Recruit token to base.'); } }];
  define('rad-116', { textDe: 'Deploy. Wenn du dies spielst oder hier eroberst, darfst du [1] bezahlen, um einen 1-Macht-Recruit-Token in deine Basis zu spielen.',
    triggers: [{ on: 'play', text: 'Played: [1] for a Recruit token?', steps: posterSteps },
      { on: 'conquer', who: 'you', here: true, text: 'Conquered here: [1] for a Recruit token?', steps: posterSteps }] });
  // Dockside Lock-Up (Typ-Korrektur: Gear): Deploy. Beim Spielen verbanne eine Einheit hier. Haeltst du hier, toete dies, um die verbannte Karte ohne Kosten zu spielen.
  define('rad-136', { type: 'gear', textDe: 'Deploy. Wenn du dies spielst, verbanne eine Einheit hier. Wenn du hier hältst, töte dies, um die verbannte Karte zu spielen (ohne Kosten; Token sind keine Karten).',
    triggers: [{ on: 'play', text: 'Played: banish a unit here.',
      targets: [{ key: 'unit', prompt: 'Dockside Lock-Up: choose a unit here (banish).', min: 1, max: 1, cand: c => ids(c.E.unitsAtZone(c.state, c.card ? c.card.zone : c.ev.to)) }],
      resolve(c) { const u = c.tc('unit')[0]; if (c.card) c.card.lockId = null; if (!u) return; const isCard = !u.token; if (c.E.banish(c.state, u)) { if (c.card && isCard) c.card.lockId = u.id; c.log('banishes ' + nm(c, u) + '.'); } } },
      { on: 'hold', who: 'you', here: true, text: 'Held here: kill this to play the banished card.',
        condition: c => { const k = c.card && c.card.lockId && c.E.getCard(c.state, c.card.lockId); return !!k && k.zone === 'banished'; },
        resolve(c) { const k = c.E.getCard(c.state, c.card.lockId); if (!k || k.zone !== 'banished') return; const o = { player: c.controller, to: 'base', ignoreEnergy: true, ignorePower: true };
          c.card.lockId = null; c.E.kill(c.state, c.card); if (c.canPlay(k, o)) { c.playFree(k, o); c.log('plays ' + nm(c, k) + ' from banishment (without cost).'); } } }] });

  // ---- Einheiten
  // Herald of the Emperor: Wenn du mich spielst, waehle eine eigene Einheit. Ihre Grundmacht wird in diesem Zug 5.
  define('rad-118', { textDe: 'Wenn du mich spielst, wähle eine eigene Einheit. Ihre Grundmacht wird in diesem Zug 5.',
    triggers: [{ on: 'play', text: 'Played: a friendly unit\'s base Might becomes 5.', targets: [{ key: 'unit', prompt: 'Herald of the Emperor: choose a friendly unit (base Might 5).', min: 1, max: 1, cand: c => ids(H.friendly(c)) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { baseMight: 5, until: 'endOfTurn' }); c.log('sets the base Might of ' + nm(c, u) + ' to 5 this turn.'); } } }] });
  // Hunting Dog: Deathknell - spiele einen 1-Macht-Bird-Token (Deflect) in deine Basis.
  define('rad-119', { textDe: 'Deathknell: Spiele einen 1-Macht-Bird-Token mit Deflect in deine Basis.',
    triggers: [{ on: 'death', deathknell: true, text: 'I die: Bird token to base.', resolve(c) { if (c.E.createToken(c.state, c.controller, 'bird', 'base', { played: true })) c.log('plays a Bird token to base.'); } }] });
  // Meticulous Restorationist (Typ-Korrektur: Einheit): Spielst du eine Karte mit Energiekosten 7+, darfst du mich fuer [C] aus dem Trash spielen.
  define('rad-120', { type: 'unit', textDe: 'Wenn du eine Karte mit Energiekosten 7 oder mehr spielst, darfst du mich für [C] aus deinem Trash spielen.',
    triggers: [{ on: 'played', who: 'you', zone: 'trash', text: 'Card with 7+ Energy played: play from your trash for [C]?', condition: c => c.ev.energyCost >= 7 && c.src.zone === 'trash',
      steps: [c => { if (c.src.zone === 'trash' && c.canPay(orderC()) && c.canPlay(c.src, { to: 'base', ignoreEnergy: true, ignorePower: true })) c.askMay({ key: 'm', prompt: 'Meticulous Restorationist: pay [C] and play from your trash?' }); },
        c => { const o = { to: 'base', ignoreEnergy: true, ignorePower: true }; if (c.yes('m') && c.src.zone === 'trash' && c.canPlay(c.src, o) && c.pay(orderC())) { c.playFree(c.src, o); c.log('plays ' + nm(c, c.src) + ' for [C] from the trash.'); } }] }] });
  // Party Crasher: Ich koste [1] weniger je erschoepfter eigener Einheit. Tank.
  define('rad-122', { textDe: 'Ich koste [1] weniger für jede erschöpfte Einheit, die du kontrollierst. Tank.',
    costMod: c => { const n = EE().unitsOnBoard(c.state).filter(u => u.controller === c.controller && u.exhausted).length; return n ? { energy: -n } : null; } });
  // Dune Devourer: Als Zusatzkosten darfst du eine eigene Einheit toeten; dann koste ich [2] weniger. Deflect.
  define('rad-125', { textDe: 'Als Zusatzkosten darfst du eine eigene Einheit töten. Wenn du das tust, koste ich [2] weniger. Deflect.',
    targets: [{ key: 'sac', cost: true, costAction: 'kill', reduce: { energy: 2 }, min: 0, max: 1, prompt: 'Dune Devourer: kill a friendly unit (costs [2] less)?', cand: c => ids(H.friendly(c)) }] });
  // Mournful Spirit: Deathknell - du darfst eine Einheit oder ein Gear hier toeten.
  define('rad-126', { textDe: 'Deathknell: Du darfst eine Einheit oder ein Gear hier töten.',
    triggers: [{ on: 'death', deathknell: true, text: 'I die: kill a unit or gear here?',
      targets: [{ key: 'obj', prompt: 'Mournful Spirit: choose a unit or gear here (kill), or none.', min: 0, max: 1,
        cand: c => { const z = c.ev.zone, here = x => z !== 'base' || x.controller === c.controller; return ids(c.E.unitsAtZone(c.state, z).filter(here).concat(c.E.gearAtZone(c.state, z).filter(here))); } }],
      resolve(c) { const x = c.tc('obj')[0]; if (x && onBoard(c, x)) { c.E.kill(c.state, x); c.log('kills ' + nm(c, x) + '.'); } } }] });
  // Steadfast Outrider: Tank. Bei 2+ anderen eigenen Einheiten und/oder Gear an meinem Battlefield habe ich +2 Macht.
  define('rad-128', { textDe: 'Tank. Solange 2 oder mehr andere eigene Einheiten und/oder Gear an meinem Battlefield sind, habe ich +2 Macht.',
    mightMod: (state, src, t) => { if (t.id !== src.id || !isBf(src.zone)) return 0; const E = EE();
      const n = E.unitsAtZone(state, src.zone).filter(u => u.id !== src.id && u.controller === src.controller).length + E.gearAtZone(state, src.zone).filter(g => g.controller === src.controller).length; return n >= 2 ? 2 : 0; } });
  // Trifarian Captain: Sieh dir die obersten 4 Karten an. Du darfst eine Einheit oder ein Gear (Energie <= 3, Power <= [A]) aufdecken und ziehen. Recycle den Rest.
  define('rad-129', { textDe: 'Wenn du mich spielst, sieh dir die obersten 4 Karten deines Decks an. Du darfst eine Einheit oder ein Gear mit Energiekosten höchstens 3 und Powerkosten höchstens [A] aufdecken und ziehen. Recycle den Rest.',
    triggers: [{ on: 'play', text: 'Played: look at the top 4 cards.',
      steps: [c => { const top = c.E.lookTop(c.state, c.controller, 4); c.mem.all = ids(top); if (!top.length) return;
          const cand = top.filter(x => { const d = defs[x.defId]; return (d.type === 'unit' || d.type === 'gear') && (d.energy || 0) <= 3 && (d.power || 0) <= 1; }).map(x => x.id);
          c.askCards({ key: 'pick', prompt: 'Trifarian Captain: draw a unit or gear? The rest is recycled.', candidates: cand, min: 0, max: 1, cards: top.map(x => ({ id: x.id, defId: x.defId })) }); },
        c => { const pick = (c.mem.pick || [])[0];
          for (const id of c.mem.all || []) { const x = c.E.getCard(c.state, id); if (!x || x.zone !== 'deck') continue; if (id === pick) { c.E.moveToHand(c.state, x); c.E.announceReveal(c.state, c.controller, [x], 'deck'); } else c.E.recycleCard(c.state, x); } }] }] });
  // Battlefield Armorer (Typ-Korrektur: Einheit): Stirbt ein eigenes Gear an einem Battlefield, darfst du [1] bezahlen, um es auf die Hand seines Besitzers zurueckzugeben.
  define('rad-130', { type: 'unit', textDe: 'Wenn ein eigenes Gear an einem Battlefield stirbt, darfst du [1] bezahlen, um es auf die Hand seines Besitzers zurückzugeben.',
    triggers: [{ on: 'death', who: 'you', text: 'Gear died: [1] to return it to hand?', condition: c => c.ev.ctype === 'gear' && isBf(c.ev.zone) && !c.ev.token,
      steps: [c => { const g = c.E.getCard(c.state, c.ev.cardId); if (g && g.zone === 'trash' && c.canPay({ energy: 1 })) c.askMay({ key: 'm', prompt: 'Battlefield Armorer: Pay [1] to return ' + nm(c, g) + ' to hand?' }); },
        c => { const g = c.E.getCard(c.state, c.ev.cardId); if (c.yes('m') && g && g.zone === 'trash' && c.pay({ energy: 1 })) { c.E.moveToHand(c.state, g); c.log('pays [1]; ' + nm(c, g) + ' returns to hand.'); } }] }] });
  // Demacian Illuminators (Typ-Korrektur: Einheit): Sterben eine oder mehrere eigene Einheiten, buffe eine eigene Einheit.
  define('rad-131', { type: 'unit', textDe: 'Wenn eine oder mehrere eigene Einheiten sterben, gib einer eigenen Einheit einen Buff.',
    triggers: [{ on: 'diedBatch', who: 'you', text: 'Friendly units died: Buff a friendly unit.',
      targets: [{ key: 'unit', prompt: 'Demacian Illuminators: choose a friendly unit (Buff).', min: 1, max: 1, cand: c => ids(H.friendly(c)) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.buffCard(c.state, u, c.controller); c.log('gives ' + nm(c, u) + ' a buff.'); } } }] });
  // Jarvan IV, Royal Heir: Assault, Tank. Wenn ich angreife, darfst du eine eigene Einheit zu meinem Battlefield bewegen.
  define('rad-133', { textDe: 'Assault. Tank. Wenn ich angreife, darfst du eine eigene Einheit zu meinem Battlefield bewegen.',
    triggers: [{ on: 'attack', text: 'I attack: move a friendly unit here?',
      targets: [{ key: 'unit', prompt: 'Jarvan IV: choose a friendly unit (move it to my battlefield), or none.', min: 0, max: 1, cand: c => ids(H.friendly(c).filter(u => u.zone !== c.ev.bf)) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u && u.zone !== c.ev.bf && c.E.moveUnit(c.state, u, c.ev.bf, { effect: true })) { c.E.joinAttack(c.state, u); c.log('moves ' + nm(c, u) + ' to ' + c.E.bfName(c.state, c.ev.bf) + '.'); } } }] });
  // Mordekaiser, Dominating: Wenn du mich spielst oder ich angreife, darfst du 1 Karte abwerfen, um eine Einheit oder ein Gear zu toeten.
  const mordTarget = { key: 'obj', prompt: 'Mordekaiser: choose a unit or gear (kill it if you discard 1 card), or none.', min: 0, max: 1, cand: c => ids(c.E.permanents(c.state)) };
  const mordSteps = [c => { if (c.tc('obj').length && c.me.hand.length) c.askCards({ key: 'd', prompt: 'Mordekaiser: Discard 1 card to kill ' + nm(c, c.tc('obj')[0]) + ' (or none)?', candidates: ids(c.me.hand), min: 0, max: 1 }); },
    c => { const x = c.tc('obj')[0], d = (c.mem.d || [])[0]; if (!x || !d || !onBoard(c, x)) return;
      c.E.discard(c.state, c.controller, d); c.E.kill(c.state, x); c.log('discards 1 card and kills ' + nm(c, x) + '.'); }];
  define('rad-137', { textDe: 'Wenn du mich spielst oder wenn ich angreife, darfst du 1 Karte abwerfen, um eine Einheit oder ein Gear zu töten.',
    triggers: [{ on: 'play', text: 'Played: discard 1 card to kill a unit or gear?', targets: [mordTarget], steps: mordSteps },
      { on: 'attack', text: 'I attack: discard 1 card to kill a unit or gear?', targets: [mordTarget], steps: mordSteps }] });
  // Seraphine, Not Alone: Wenn du mich spielst oder ich erschoepft werde, spiele einen Recruit-Token in deine Basis. +1 Macht je andere erschoepfte eigene Einheit.
  const seraRes = c => { if (c.E.createToken(c.state, c.controller, 'recruit', 'base', { played: true })) c.log('plays a Recruit token to base.'); };
  define('rad-138', { textDe: 'Wenn du mich spielst oder ich erschöpft werde, spiele einen 1-Macht-Recruit-Token in deine Basis. Ich habe +1 Macht für jede andere erschöpfte Einheit, die du kontrollierst.',
    mightMod: (state, src, t) => (t.id === src.id && onBoard(null, src) ? exhaustedOthers(state, src) : 0),
    triggers: [{ on: 'play', text: 'Played: Recruit token to base.', resolve: seraRes }, { on: 'exhausted', who: 'self', text: 'I become exhausted: Recruit token to base.', resolve: seraRes }] });

})(typeof globalThis !== 'undefined' ? globalThis : this);
