(function (root) { const RB = root.RB = root.RB || {};
  // Vendetta (VEN), Gruppe body. Jede Karte mit RB.Cards.define('ven-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md ("Vendetta") und docs/AGENT_BRIEF_CARDS.md.
  // [Empower]-Kosten, [Flow]-Kosten und "[Empowered][>] I have +N [S] / [Keywords]" liest cards.js aus dem Kartentext; die Beweis-Karten stehen in cards.ven.core.js.
  // Offene Karten: node tools/todo-cards.js VEN <Gruppe>   (Engine-Wuensche: test/requests/ven.body.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;   // Engine-Helfer fuer statische Hooks (grants, mightMod, costAura ... bekommen kein ctx)
  const nm = (c, x) => c.E.cardName(x);

  // Brutal Hunter / Legion Marauder: [Empower] und "Empowered: +N Might / Ganking" kommen aus dem Rohtext.
  define('ven-070', { textDe: 'Empower [3]. Empowered: Ich habe +2 Macht und Ganking.' });
  define('ven-074', { textDe: 'Empower – [1] oder [C]. Empowered: Ich habe +1 Macht.' });
  // Jagged Cutlass: Equipment (+2 Macht, Equip [C]) komplett aus den Rohdaten.
  // (Rohtext ohne Klammern um "Equip": Equip-Kosten daher explizit.)
  define('ven-073', { ...RB.EquipFx['ven-073'], textDe: 'Equip [C]. +2 Macht.' });

  // Platewyrm Egg: kommt erschoepft; Empower [1], [T] (Rohtext); Reaction, [T]: [Add] [1], Empowered stattdessen [2].
  // ([Reaction] steht hier nur vor der Faehigkeit, die Karte selbst ist kein Reaction-Gear.)
  define('ven-075', { textDe: 'Kommt erschöpft ins Spiel. Empower – [1], Erschöpfen. Reaction, Erschöpfen: Füge [1] hinzu; bin ich Empowered, stattdessen [2].',
    entersExhausted: true,
    activated: [{ text: 'Exhaust: +1 Energy (Empowered: +2).', timing: 'reaction', cost: { exhaust: true }, mana: { energy: 1 } }],
    manaBonus: (state, src, host) => (host === src && EE().isEmpowered(src) ? { energy: 1 } : null) });

  // Repair Specialist: Assault in Hoehe der Anzahl deiner Gear.
  define('ven-076', { textDe: 'Ich habe Assault in Höhe der Anzahl deiner Gear.',
    grants: (state, src, t) => { if (t !== src || (src.zone !== 'base' && src.zone !== 'bf0' && src.zone !== 'bf1')) return [];
      const n = EE().gearOnBoard(state).filter(g => g.controller === src.controller).length; return new Array(n).fill('Assault'); } });

  // Tools of Empire: Empower [2] (Rohtext). [T]: Eine Einheit erhaelt +2 Macht in diesem Zug; ist das Gear Empowered, stattdessen +4.
  define('ven-077', { textDe: 'Empower [2]. Erschöpfen: Eine Einheit erhält +2 Macht in diesem Zug; bin ich Empowered, stattdessen +4.',
    activated: [{ text: 'Exhaust: a unit gets +2 Might (Empowered: +4) this turn.', cost: { exhaust: true }, targets: [unitAny(1)],
      resolve(c) { const u = c.tc('unit')[0]; if (!u) return; const n = c.card && c.E.isEmpowered(c.card) ? 4 : 2;
        c.E.addMod(u, { might: n, until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' +' + n + ' Might (this turn).'); } }] });

  // Baccai Witherclaw: Empower [1][A][A], Empowered +2 Macht (Rohtext). Empowered, Deathknell: Kanalisiere 2 Runen erschoepft.
  define('ven-078', { textDe: 'Empower [1][A][A]. Empowered: +2 Macht. Empowered, Deathknell: Kanalisiere 2 Runen erschöpft.',
    triggers: [{ on: 'death', deathknell: true, text: 'I die Empowered: channel 2 Runes exhausted.', condition: c => (c.ev.empowered || 0) > 0,
      resolve(c) { c.E.channel(c.state, c.controller, 2, true); } }] });

  // Dame the Despoiler: Empower [5][C] (Rohtext). Empowered: Wenn ich angreife oder verteidige, waehle eine Einheit hier:
  // meine Macht steigt in diesem Zug auf ihre Macht (falls hoeher), dann +1 Macht in diesem Zug.
  const dameTrig = on => ({ on, text: 'I ' + (on === 'attack' ? 'attack' : 'defend') + ' (Empowered): Match Might, +1.', condition: c => !!c.card && c.E.isEmpowered(c.card),
    targets: [{ key: 'unit', prompt: 'Dame the Despoiler: choose a unit here.', min: 1, max: 1, cand: c => ids(c.E.unitsAtZone(c.state, c.ev.bf)) }],
    resolve(c) { const me = c.card, t = c.tc('unit')[0]; if (!me || !t) return;
      const d = c.E.getMight(c.state, t) - c.E.getMight(c.state, me);
      if (d > 0) c.E.addMod(me, { might: d, until: 'endOfTurn' });
      c.E.addMod(me, { might: 1, until: 'endOfTurn' }); c.log('Might of ' + nm(c, me) + ': ' + (d > 0 ? 'to ' + nm(c, t) + ' matched, ' : '') + '+1 this turn.'); } });
  define('ven-079', { textDe: 'Empower [5][C]. Empowered: Wenn ich angreife oder verteidige, wähle eine Einheit hier. Meine Macht steigt in diesem Zug auf ihre Macht, dann erhalte ich +1 Macht in diesem Zug.',
    triggers: [dameTrig('attack'), dameTrig('defend')] });

  // Noxian Demolitionist: Wenn ich erobere, darfst du ein Gear toeten, dessen Energiekosten hoechstens meine Macht betragen.
  define('ven-080', { textDe: 'Wenn ich erobere, darfst du ein Gear töten, dessen Energiekosten höchstens meiner Macht entsprechen.',
    triggers: [{ on: 'conquer', text: 'I conquer: you may kill a gear (Energy cost <= my Might).',
      targets: [{ key: 'gear', prompt: 'Noxian Demolitionist: kill a gear (Energy cost at most my Might)? No choice = nothing.', min: 0, max: 1,
        cand: c => { const m = c.card ? c.E.getMight(c.state, c.card) : (defs[c.defId].might || 0); return c.E.gearOnBoard(c.state).filter(g => (defs[g.defId].energy || 0) <= m).map(g => g.id); } }],
      resolve(c) { const g = c.tc('gear')[0]; if (g) { c.log('kills ' + nm(c, g) + '.'); c.E.kill(c.state, g); } } }] });

  // Onslaught: +6 Macht in diesem Zug; Flow [4] (Rohtext).
  define('ven-081', { textDe: 'Eine Einheit erhält +6 Macht in diesem Zug. Flow [4].', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: 6, until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' +6 Might (this turn).'); } } });

  // Profiteer: Wenn du mich spielst, darfst du etwas Eigenes entempowern, um eine Legende, Einheit oder ein Gear zu empowern.
  const empowerable = c => { const L = [c.state.players[0].legend, c.state.players[1].legend]; return L.concat(c.E.unitsOnBoard(c.state), c.E.gearOnBoard(c.state)).filter(x => x && c.E.canEmpower(x)); };
  const ownEmpowered = c => [c.me.legend].concat(c.E.unitsOnBoard(c.state), c.E.gearOnBoard(c.state)).filter(x => x && x.controller === c.controller && c.E.isEmpowered(x));
  define('ven-082', { textDe: 'Wenn du mich spielst, darfst du etwas Eigenes entempowern, um eine Legende, Einheit oder ein Gear zu empowern.',
    triggers: [{ on: 'play', text: 'I am played: you may disempower something of yours to Empower something.',
      steps: [c => { if (!ownEmpowered(c).length) return; c.askMay({ key: 'go', prompt: 'Profiteer: disempower something of yours to Empower a Legend, unit or gear?' }); },
        c => { if (!c.yes('go')) return; c.askCards({ key: 'd', prompt: 'Profiteer: what do you disempower?', candidates: ids(ownEmpowered(c)), min: 1, max: 1 }); },
        c => { const d = c.E.getCard(c.state, (c.mem.d || [])[0]); if (!d || !c.E.disempower(c.state, d, c.controller)) return; c.mem.paid = 1;
          c.askCards({ key: 'e', prompt: 'Profiteer: which Legend, unit or gear do you Empower?', candidates: ids(empowerable(c)), min: 1, max: 1 }); },
        c => { const e = c.E.getCard(c.state, (c.mem.e || [])[0]); if (c.mem.paid && e && c.E.empower(c.state, e, c.controller)) c.log('empowers ' + nm(c, e) + '.'); }] }] });

  // Rampage: Optionale Zusatzkosten [C]. Waehle eine eigene und eine gegnerische Einheit. Wurden die Kosten bezahlt, erhaelt die eigene +2 Macht in diesem Zug.
  // Dann fuegen sie sich gegenseitig Schaden in Hoehe ihrer Macht zu.
  define('ven-083', { textDe: 'Du darfst als Zusatzkosten [C] bezahlen. Wähle eine eigene und eine gegnerische Einheit. Bei bezahlten Zusatzkosten erhält die eigene +2 Macht in diesem Zug. Sie fügen sich gegenseitig Schaden in Höhe ihrer Macht zu.',
    extraCost: { energy: 0, power: 1, any: 0 },
    targets: [{ key: 'mine', prompt: 'Choose a friendly unit.', min: 1, max: 1, cand: c => ids(friendly(c)) },
      { key: 'foe', prompt: 'Choose an enemy unit.', min: 1, max: 1, cand: c => ids(enemy(c)) }],
    resolve(c) { const a = c.tc('mine')[0], b = c.tc('foe')[0]; if (!a || !b) return;
      if (c.paid) { c.E.addMod(a, { might: 2, until: 'endOfTurn' }); c.log('gives ' + nm(c, a) + ' +2 Might (this turn).'); }
      const ma = c.E.getMight(c.state, a), mb = c.E.getMight(c.state, b); c.damage(b, ma); c.damage(a, mb);
      c.log(nm(c, a) + ' and ' + nm(c, b) + ' deal ' + ma + ' respectively ' + mb + ' damage to each other.'); } });

  // Ambessa, The Wolf: Empower [3][C], Empowered +3 Macht (Rohtext). Empowered: Mir kann nur Schaden zugefuegt werden, wenn ich im Kampf bin.
  define('ven-084', { textDe: 'Empower [3][C]. Empowered: +3 Macht; mir kann nur Schaden zugefügt werden, wenn ich im Kampf bin.',
    preventDamage: (state, t) => EE().isEmpowered(t) && !t.attacking && !t.defending });

  // Decree of Strength: Waehle einen Gegner. Er zeigt seine Hand, du waehlst eine Mind-Karte daraus, er recycelt sie.
  define('ven-085', { textDe: 'Wähle einen Gegner. Er zeigt seine Hand; du wählst eine Mind-Karte daraus. Er recycelt sie.',
    steps: [c => { const hand = c.E.revealHand(c.state, c.controller, c.oppIdx); const mind = hand.filter(x => (defs[x.defId].domains || []).indexOf('Mind') >= 0);
        if (!mind.length) { c.log('finds no Mind card.'); return; }
        c.askCards({ key: 'k', prompt: 'Decree of Strength: choose a Mind card from the opponent\'s hand (it is recycled).', candidates: mind.map(x => x.id), min: 1, max: 1, cards: hand.map(x => ({ id: x.id, defId: x.defId })) }); },
      c => { const k = c.E.getCard(c.state, (c.mem.k || [])[0]); if (k && k.zone === 'hand') { c.E.recycleCard(c.state, k); c.log('makes the opponent ' + nm(c, k) + ' recycle.'); } }] });

  // Hextech Disc: Empower – [T] (Rohtext). Entempowere dies, [1], [T]: Spiele einen 3-Macht-Mech-Token in deine Basis.
  define('ven-087', { textDe: 'Empower – Erschöpfen. Entempowere dies, [1], Erschöpfen: Spiele einen Mech-Token (3 Macht) in deine Basis.',
    activated: [{ text: 'Disempower this, [1], Exhaust: Mech token to base.', cost: { energy: 1, exhaust: true, disempower: true },
      resolve(c) { if (c.E.createToken(c.state, c.controller, 'mech', 'base')) c.log('plays a Mech token to base.'); } }] });

  // Wild Claw: Sieh die obersten 5 Karten deines Main Decks an. Du darfst eine Einheit oder ein Gear daraus verbannen und mit [5] weniger Energie spielen.
  // Recycle den Rest. Dann darfst du sie empowern.
  define('ven-089', { textDe: 'Sieh die obersten 5 Karten deines Decks an. Du darfst eine Einheit oder ein Gear daraus verbannen und spielen ([5] weniger Energie). Recycle den Rest. Dann darfst du die gespielte Karte empowern.',
    steps: [c => { const top = c.E.lookTop(c.state, c.controller, 5) || []; c.mem.top = top.map(x => x.id);
        const ok = top.filter(x => { const t = defs[x.defId].type; return (t === 'unit' || t === 'gear') && c.canPlay(x, { reduceEnergy: 5 }); });
        c.askCards({ key: 'k', prompt: 'Wild Claw: banish a unit or gear and play it for [5] less Energy? None = recycle everything.', candidates: ok.map(x => x.id), min: 0, max: 1, cards: top.map(x => ({ id: x.id, defId: x.defId })) }); },
      c => { const k = c.E.getCard(c.state, (c.mem.k || [])[0]); if (!k || k.zone !== 'deck') return; c.E.banish(c.state, k);
        if (defs[k.defId].type === 'unit') { const ds = c.E.unitDestinations(c.state, c.controller, k); c.mem.ds = ds;
          if (ds.length > 1) c.askOption({ key: 'd', prompt: 'Wild Claw: Where do you play ' + nm(c, k) + '?', options: ds.map(z => z === 'base' ? 'Base' : c.E.bfName(c.state, z)) }); } },
      c => { const k = c.E.getCard(c.state, (c.mem.k || [])[0]);
        if (k && k.zone === 'banished') { const o = { reduceEnergy: 5 }; if (defs[k.defId].type === 'unit') o.to = (c.mem.ds || ['base'])[c.mem.d || 0] || 'base';
          if (c.playFree(k, o) !== false) { c.mem.played = k.id; c.log('plays ' + nm(c, k) + ' ([5] less).'); } }
        for (const id of c.mem.top || []) { const x = c.E.getCard(c.state, id); if (x && x.zone === 'deck') c.E.recycleCard(c.state, x); }
        const e = c.mem.played && c.E.getCard(c.state, c.mem.played); if (e && c.E.canEmpower(e)) c.askMay({ key: 'emp', prompt: 'Wild Claw: ' + nm(c, e) + ' empower?' }); },
      c => { const e = c.mem.played && c.E.getCard(c.state, c.mem.played); if (e && c.yes('emp')) c.E.empower(c.state, e, c.controller); }] });

  // Cataclysmic Duel: Jeder Spieler waehlt eine Einheit, die er kontrolliert. Toete den Rest.
  define('ven-090', { textDe: 'Jeder Spieler wählt eine Einheit, die er kontrolliert. Töte den Rest.',
    steps: [c => { c.askCards({ key: 'a', prompt: 'Cataclysmic Duel: choose your unit that survives.', candidates: ids(friendly(c)), min: 1, max: 1 }); },
      c => { c.askCards({ key: 'b', player: c.oppIdx, prompt: 'Cataclysmic Duel: choose your unit that survives.', candidates: ids(enemy(c)), min: 1, max: 1 }); },
      c => { const keep = (c.mem.a || []).concat(c.mem.b || []);
        for (const u of c.E.unitsOnBoard(c.state).slice()) if (keep.indexOf(u.id) < 0) c.E.kill(c.state, u); c.log('All other units are killed.'); }] });

  // Corrupted Dragon: Ist dein Punktestand nicht innerhalb von 3 Punkten vom Siegpunktestand, komme ich bereit ins Spiel.
  // Wenn ich angreife, darfst du beliebig viele gegnerische Einheiten hier mit Macht 5 oder weniger in ihre Basis bewegen.
  define('ven-091', { textDe: 'Bist du nicht innerhalb von 3 Punkten vom Sieg, komme ich bereit ins Spiel. Wenn ich angreife, darfst du beliebig viele gegnerische Einheiten hier mit Macht 5 oder weniger in ihre Basis bewegen.',
    entersReady: (state, p) => state.players[p].points < EE().winScore(state) - 3,
    triggers: [{ on: 'attack', text: 'I attack: you may move enemy units (Might <= 5) here to their base.',
      steps: [c => { const l = c.E.unitsAtZone(c.state, c.ev.bf).filter(u => u.controller !== c.controller && c.E.getMight(c.state, u) <= 5);
          if (l.length) c.askCards({ key: 'm', prompt: 'Corrupted Dragon: which enemy units (Might 5 or less) do you move to their base?', candidates: ids(l), min: 0, max: l.length }); },
        c => { for (const id of c.mem.m || []) { const u = c.E.getCard(c.state, id); if (u && u.zone === c.ev.bf) { c.E.moveUnit(c.state, u, 'base'); c.log('moves ' + nm(c, u) + ' to base.'); } } }] }] });


  // ---- Engine-Abschluss: Restkarten (Body) ----
  const dm = (c, k) => c.E.addMod(c.card, { keywords: [k], until: 'endOfTurn' });
  // Fretful Feline: Wenn ich bereit werde (auch in der Awaken-Phase), +2 Macht in diesem Zug.
  define('ven-071', { textDe: 'Wenn ich bereit werde, erhalte ich +2 Macht in diesem Zug.',
    triggers: [{ on: 'ready', who: 'self', text: 'I become ready: +2 Might.', condition: c => !!c.card, resolve(c) { if (c.card) c.E.addMod(c.card, { might: 2, until: 'endOfTurn' }); } }] });
  // Gangplank, Naval: Empowered: Wuerde ein Zauber/eine Faehigkeit, der/die mich waehlt, mich betaeuben, mir -Macht geben oder mich auf die Hand zurueckgeben, erhalte ich stattdessen +3 Macht.
  define('ven-086', { textDe: 'Empower [C][C]. Empowered: Würde ein Zauber oder eine Fähigkeit, der/die mich wählt, mich betäuben, mir -Macht geben oder mich auf die Hand zurückgeben, erhalte ich stattdessen +3 Macht.',
    replaceEffect: (state, src, target, kind) => (target === src && EE().isEmpowered(src) ? { might: 3, until: 'endOfTurn' } : false) });
  // Jayce, Hammer in Hand: Wenn ich bereit werde, waehle eins: Assault 2 / Deflect 2 / Ganking bis Zugende.
  define('ven-088', { textDe: 'Wenn ich bereit werde, wähle eins, das ich in diesem Zug erhalte: Assault 2, Deflect 2 oder Ganking.', keywords: { Assault: false, Deflect: false, Ganking: false },   // die Schluesselwoerter stehen nur im Moduswahl-Text
    triggers: [{ on: 'ready', who: 'self', text: 'I become ready: Assault 2, Deflect 2 or Ganking.', condition: c => !!c.card,
      steps: [c => c.askOption({ key: 'm', prompt: 'Jayce: choose one for this turn.', options: ['Assault 2', 'Deflect 2', 'Ganking'] }),
        c => { if (!c.card) return; const k = ['Assault 2', 'Deflect 2', 'Ganking'][c.mem.m || 0]; dm(c, k); c.log('gains ' + k + ' this turn.'); }] }] });
  // Renekton, Brute: [1]: +1 Macht diesen Zug. Wenn meine Macht 10 oder mehr wird, empowere mich. Empowered: Deflect und Ganking (aus dem Text).
  define('ven-092', { textDe: '[1]: Ich erhalte +1 Macht in diesem Zug. Wenn meine Macht 10 oder mehr wird, empowere mich. Empowered: Ich habe Deflect und Ganking.', mightTrigger: 10,
    activated: [{ text: '[1]: +1 Might this turn.', cost: { energy: 1 }, resolve(c) { if (c.card) { c.E.addMod(c.card, { might: 1, until: 'endOfTurn' }); c.log('gets +1 Might this turn.'); } } }],
    triggers: [{ on: 'mightReached', text: 'My Might is 10 or more: Empower me.', condition: c => !!c.card, resolve(c) { if (c.card && c.E.empower(c.state, c.card, c.controller)) c.log('becomes Empowered.'); } }] });

})(typeof globalThis !== 'undefined' ? globalThis : this);
