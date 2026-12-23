(function (root) { const RB = root.RB = root.RB || {};
  // Vendetta (VEN), Gruppe calm. Jede Karte mit RB.Cards.define('ven-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md ("Vendetta") und docs/AGENT_BRIEF_CARDS.md.
  // [Empower]-Kosten, [Flow]-Kosten und "[Empowered][>] I have +N [S] / [Keywords]" liest cards.js aus dem Kartentext; die Beweis-Karten stehen in cards.ven.core.js.
  // Offene Karten: node tools/todo-cards.js VEN <Gruppe>   (Engine-Wuensche: test/requests/ven.calm.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;   // Engine-Helfer fuer statische Hooks (grants, mightMod, costAura ... bekommen kein ctx)
  const hasDomain = (defId, d) => (defs[defId].domains || []).indexOf(d) >= 0;
  const mightTurn = (c, u, n) => { c.E.addMod(u, { might: n, until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' +' + n + ' Might (this turn).'); };

  // ---- Einheiten ----
  // Esteemed Hierophant: Bei 7+ Runen wird aller Schaden von gegnerischen Zaubern und Faehigkeiten an mir verhindert.
  define('ven-025', { textDe: 'Solange du 7 oder mehr Runen kontrollierst, wird aller Schaden verhindert, den gegnerische Zauber und Fähigkeiten mir zufügen würden.',
    preventDamage: (state, target, o) => !!o && (o.kind === 'spell' || o.kind === 'ability') && o.controller !== target.controller && EE().runeCount(state, target.controller) >= 7 });
  // Field Musicians: Wenn du mich spielst, gib einer Einheit +3 Macht in diesem Zug.
  define('ven-026', { textDe: 'Wenn du mich spielst, gib einer Einheit +3 Macht in diesem Zug.',
    triggers: [{ on: 'play', text: 'I am played: a unit gets +3 Might this turn.', targets: [unitAny(1)],
      resolve(c) { const u = c.tc('unit')[0]; if (u) mightTurn(c, u, 3); } }] });
  // Hand Hammer: reines Equipment (Equip [C], +1 Macht).
  define('ven-027', { ...RB.EquipFx['ven-027'], textDe: 'Equip [C]. +1 Macht.' });
  // Ol' Poro: Kann nicht in deinem ersten, zweiten oder dritten Zug gespielt werden.
  define('ven-029', { textDe: 'Ich kann nicht in deinem ersten, zweiten oder dritten Zug gespielt werden.', destOk: (state, p) => (state.players[p].turnCount || 0) > 3 });
  // Serene Ascetic: Empower [3]; Empowered: Deflect und Shield 3 (aus dem Text gelesen).
  define('ven-030', { textDe: 'Empower [3]. Empowered: Ich habe Deflect und Shield 3.' });
  // Frostcoat Mother: Empower [12], kostet [1] weniger je Rune; Empowered: +3 Macht (aus dem Text gelesen).
  define('ven-032', { textDe: 'Empower [12]; kostet [1] weniger für jede Rune, die du kontrollierst. Empowered: Ich habe +3 Macht.' });
  // Pakaa Protector: Wenn ich mich bewege, decke die oberste Karte deines Main Decks auf. Einheit: ziehe sie. Sonst in den Trash und ich bekomme +2 Macht (diesen Zug).
  define('ven-033', { textDe: 'Wenn ich mich bewege: Decke die oberste Karte deines Decks auf. Ist es eine Einheit, ziehe sie. Sonst lege sie in den Trash und ich erhalte +2 Macht in diesem Zug.',
    triggers: [{ on: 'move', text: 'I move: reveal the top card.',
      resolve(c) {
        const top = c.E.revealTop(c.state, c.controller, 1)[0]; if (!top) return;
        if (defs[top.defId].type === 'unit') { c.E.moveCardTo(c.state, top, 'hand'); c.log('reveals ' + c.E.cardName(top) + ' and draws it.'); }
        else { c.E.moveCardTo(c.state, top, 'trash'); c.log('reveals ' + c.E.cardName(top) + ' and puts it into the trash.'); if (c.card) mightTurn(c, c.card, 2); }
      } }] });
  // Tomb-Raider Barbara: Wenn du mich spielst und 7+ Runen kontrollierst, waehle ein gegnerisches Gear. Ist es Empowered, entempowere es, sonst toete es.
  define('ven-037', { textDe: 'Wenn du mich spielst und 7 oder mehr Runen kontrollierst: Wähle ein gegnerisches Gear. Ist es Empowered, entempowere es, sonst töte es.',
    triggers: [{ on: 'play', text: 'I am played (7+ Runes): disempower or kill an enemy gear.', condition: c => c.E.runeCount(c.state, c.controller) >= 7,
      targets: [{ key: 'gear', prompt: 'Choose an enemy gear.', min: 1, max: 1, cand: c => c.E.gearOnBoard(c.state).filter(g => RB.foe(g.controller, c.controller)).map(g => g.id) }],
      resolve(c) { const g = c.tc('gear')[0]; if (!g) return;
        if (c.E.isEmpowered(g)) { c.E.disempower(c.state, g, c.controller); c.log('disempowers ' + c.E.cardName(g) + '.'); } else { c.log('kills ' + c.E.cardName(g) + '.'); c.E.kill(c.state, g); } } }] });
  // Akali, Silent: Gegnerische Zauber/Faehigkeiten koennen mich nur im Kampf waehlen. Wenn ich mich zu einem Battlefield bewege: +2 Macht (diesen Zug).
  define('ven-038', { textDe: 'Gegnerische Zauber und Fähigkeiten können mich nur wählen, wenn ich im Kampf bin. Wenn ich mich zu einem Battlefield bewege, erhalte ich +2 Macht in diesem Zug.',
    cantBeChosen: (state, src, byPlayer, target) => target === src && byPlayer !== src.controller && !(state.showdown && state.showdown.combat && state.showdown.bf === src.zone),
    triggers: [{ on: 'move', text: 'I move to a battlefield: +2 Might this turn.', condition: c => c.ev.to !== 'base', resolve(c) { if (c.card) mightTurn(c, c.card, 2); } }] });
  // Riven, Shattered: Weaponmaster (aus dem Text). Wenn ich angreife, waehle eine gegnerische Einheit hier: 2 Schaden je angelegtem Equipment.
  define('ven-041', { textDe: 'Weaponmaster. Wenn ich angreife: Wähle eine gegnerische Einheit hier. Füge ihr 2 Schaden für jedes an mir angelegte Equipment zu.',
    triggers: [{ on: 'attack', text: 'I attack: 2 damage for each Equipment to an enemy unit here.',
      targets: [{ key: 'unit', prompt: 'Riven: choose an enemy unit here.', min: 1, max: 1, cand: c => c.E.unitsAtZone(c.state, c.ev.bf || (c.card && c.card.zone)).filter(u => RB.foe(u.controller, c.controller)).map(u => u.id) }],
      resolve(c) { const u = c.tc('unit')[0]; if (!u || !c.card) return; const n = c.E.equipmentOf(c.state, c.card).length; if (n > 0) { c.E.tallyNext({ ids: c.E.equipmentOf(c.state, c.card).map(g => g.id), per: 2, label: 'Equipment' }); c.damage(u, 2 * n); } } }] });   // tallyNext: UI only
  // Shen, Scourge of Shadows: Wenn ich halte und genau eine andere eigene Einheit hier ist, ziehe 1.
  define('ven-042', { textDe: 'Wenn ich halte und genau eine andere Einheit von dir hier ist: Ziehe 1 Karte.',
    triggers: [{ on: 'hold', text: 'I hold (exactly one other unit here): Draw 1.',
      condition: c => !!c.card && c.E.unitsAtZone(c.state, c.card.zone).filter(u => u !== c.card && u.controller === c.controller).length === 1, resolve(c) { c.draw(1); } }] });
  // Steel Paws: Deflect, Empower [7], Empowered: +7 Macht (aus dem Text gelesen).
  define('ven-043', { textDe: 'Deflect. Empower [7]. Empowered: Ich habe +7 Macht.' });
  // Nasus, Ascended: Deflect 2, Empower [8]; Empowered: Wenn ich erobere, punktest du 1.
  define('ven-046', { textDe: 'Deflect 2. Empower [8]. Empowered: Wenn ich erobere, punktest du 1.',
    triggers: [{ on: 'conquer', text: 'I conquer (Empowered): 1 point.', condition: c => !!c.card && c.E.isEmpowered(c.card), resolve(c) { c.E.addPoints(c.state, c.controller, 1, 'Nasus, Ascended'); } }] });

  // ---- Zauber ----
  // Resonating Strike: Waehle ein eigenes Battlefield und eine eigene Einheit an einem anderen Ort. Bewege sie dorthin, +2 Macht (diesen Zug).
  define('ven-034', { textDe: 'Hidden, Reaction. Wähle ein Battlefield, das du kontrollierst, und eine Einheit von dir an einem anderen Ort. Bewege sie zu diesem Battlefield und gib ihr +2 Macht in diesem Zug.',
    targets: [{ key: 'bf', prompt: 'Choose a battlefield you control.', min: 1, max: 1, cand: c => c.state.battlefields.filter(b => b.controller === c.controller).map(b => b.id) },
      { key: 'unit', anyLoc: true, prompt: 'Choose a friendly unit at another location.', min: 1, max: 1, cand: c => ids(c.E.unitsOnBoard(c.state).filter(u => u.controller === c.controller && u.zone !== (c.choices.bf || [])[0])) }],
    resolve(c) { const bf = c.t('bf')[0], u = c.tc('unit')[0]; if (!bf || !u || u.zone === bf) return; const b = c.E.getBf(c.state, bf); if (!b || b.controller !== c.controller) return;
      c.E.moveUnit(c.state, u, bf); c.log('moves ' + c.E.cardName(u) + ' to ' + c.E.bfName(c.state, bf) + '.'); if (u.zone === bf) mightTurn(c, u, 2); } });
  // Crumbling Sands: Kontere einen Zauber, wenn ein Gegner in diesem Zug einen anderen Zauber gespielt hat.
  define('ven-039', { textDe: 'Reaction. Kontere einen Zauber, wenn ein Gegner in diesem Zug einen anderen Zauber gespielt hat.',
    targets: [{ key: 'spell', prompt: 'Choose a spell on the chain.', min: 1, max: 1, cand: c => c.E.spellItems(c.state).filter(it => it.cardId !== c.cardId).map(it => it.cardId) }],
    resolve(c) { const id = c.t('spell')[0]; if (!id) return;
      const it = c.E.chainItems(c.state).find(x => x.cardId === id), own = it && RB.foe(it.controller, c.controller) ? 1 : 0;   // "anderer" Zauber: nicht der gekonterte selbst
      if (c.E.foes(c.state, c.controller).reduce((a, o) => a + ((c.state.players[o].playedBy || {}).spell || 0), 0) - own < 1) { c.log('No other enemy spell this turn: nothing happens.'); return; }
      if (c.E.counterSpell(c.state, id)) c.log('counters a spell.'); } });
  // Decree of Focus: Eine eigene Einheit im Kampf mit einer gegnerischen Fury-Einheit oder die ein gegnerischer Fury-Zauber waehlt: +4 Macht (diesen Zug).
  const focusCand = c => {
    const sd = c.state.showdown, chain = c.E.chainItems(c.state);
    return ids(c.E.unitsOnBoard(c.state).filter(u => u.controller === c.controller && (
      (sd && sd.combat && u.zone === sd.bf && c.E.unitsAtZone(c.state, sd.bf).some(e => RB.foe(e.controller, c.controller) && hasDomain(e.defId, 'Fury'))) ||
      chain.some(it => it.kind === 'spell' && RB.foe(it.controller, c.controller) && it.defId && hasDomain(it.defId, 'Fury') && it.targets.indexOf(u.id) >= 0))));
  };
  define('ven-040', { textDe: 'Reaction. Wähle eine eigene Einheit im Kampf mit einer gegnerischen Fury-Einheit oder die von einem gegnerischen Fury-Zauber gewählt wird. Sie erhält +4 Macht in diesem Zug.',
    targets: [{ key: 'unit', prompt: 'Choose a friendly unit in combat with an enemy Fury unit or chosen by a Fury spell.', min: 1, max: 1, cand: focusCand }],
    resolve(c) { const u = c.tc('unit')[0]; if (u) mightTurn(c, u, 4); } });

  // ---- Gear ----
  // Helm of Suppression: Empower [4][C]. Gegnerische Zauber kosten [1] mehr; ist es Empowered, stattdessen [1][A] mehr.
  define('ven-045', { textDe: 'Empower [4][C]. Zauber der Gegner kosten [1] mehr. Wenn das Gear Empowered ist, kosten sie stattdessen [1][A] mehr.',
    enemyCostAura: (state, src, p, card) => (src.zone === 'base' && !src.attachedTo && defs[card.defId].type === 'spell' ? (EE().isEmpowered(src) ? { energy: 1, any: 1 } : { energy: 1 }) : null) });


  // ---- Engine-Abschluss: Restkarten (Calm) ----
  // Affectionate Poro: Wenn ein Kampf, an dem ich beteiligt war, endet und mir in diesem Zug kein Schaden zugefuegt wurde, ziehe 1.
  define('ven-024', { textDe: 'Wenn ein Kampf, an dem ich beteiligt war, endet und mir in diesem Zug kein Schaden zugefügt wurde, ziehe 1 Karte.',
    triggers: [{ on: 'combatEnd', text: 'Combat ended (no damage taken): Draw 1.', condition: c => !!c.card && !c.E.damagedThisTurn(c.state, c.card), resolve(c) { c.draw(1); } }] });
  // Mournful Witness: Wenn ein Kampf, an dem ich beteiligt war, endet, empowere mich. Empowered: +2 Macht (aus dem Text).
  define('ven-028', { textDe: 'Wenn ein Kampf, an dem ich beteiligt war, endet, empowere mich. Empowered: +2 Macht.',
    triggers: [{ on: 'combatEnd', text: 'Combat ended: Empower me.', condition: c => !!c.card, resolve(c) { if (c.card && c.E.empower(c.state, c.card, c.controller)) c.log('becomes Empowered.'); } }] });
  // Twilight Shroud: Eine eigene Einheit erhaelt +1 Macht und kann bis Zugende nicht von gegnerischen Zaubern/Faehigkeiten gewaehlt werden. Flow [2] (aus dem Text).
  define('ven-031', { textDe: 'Eine eigene Einheit erhält +1 Macht in diesem Zug und kann in diesem Zug nicht von gegnerischen Zaubern und Fähigkeiten gewählt werden. Flow [2].',
    targets: [{ key: 'unit', prompt: 'Twilight Shroud: choose a friendly unit.', min: 1, max: 1, cand: c => ids(friendly(c)) }],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; c.E.addMod(u, { might: 1, until: 'endOfTurn' }); c.E.addMod(u, { cantBeChosen: true, until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' +1 Might; it cannot be chosen by opponents.'); } });
  // Sanction: Reaction. Waehle eins: Empower eine Einheit, am Zugende disempowere sie / Disempower eine Empowered-Einheit, am Zugende empowere sie.
  define('ven-035', { textDe: 'Reaction. Wähle eins: Empowere eine Einheit; am Zugende disempowere sie. Oder: Disempowere eine Empowered-Einheit; am Zugende empowere sie.',
    modes: [
      { text: 'Empower a unit; Disempower it at end of turn', targets: [{ key: 'unit', prompt: 'Sanction: choose a unit (Empower it, Disempower it at end of turn).', min: 1, max: 1, cand: c => ids(c.E.unitsOnBoard(c.state)) }],
        resolve(c) { const u = c.tc('unit')[0]; if (!u) return; if (c.E.empower(c.state, u, c.controller)) c.log('empowers ' + c.E.cardName(u) + '.');
          c.E.addDelayed(c.state, { at: 'endOfTurn', turn: c.state.turn, player: c.controller, kind: 'disempower', unitId: u.id }); } },
      { text: 'Disempower an Empowered unit; Empower it at end of turn', targets: [{ key: 'unit', prompt: 'Sanction: choose an Empowered unit (Disempower it, Empower it at end of turn).', min: 1, max: 1, cand: c => ids(c.E.unitsOnBoard(c.state).filter(u => c.E.isEmpowered(u))) }],
        resolve(c) { const u = c.tc('unit')[0]; if (!u) return; if (c.E.disempower(c.state, u, c.controller)) c.log('disempowers ' + c.E.cardName(u) + '.');
          c.E.addDelayed(c.state, { at: 'endOfTurn', turn: c.state.turn, player: c.controller, kind: 'empower', unitId: u.id }); } }] });
  // Sandstone Chimera: Solange ich an einem Battlefield bin, kanalisieren Spieler zu Beginn ihrer Channel-Phase nur 1 Rune.
  define('ven-036', { textDe: 'Solange ich an einem Battlefield bin, kanalisieren Spieler zu Beginn ihrer Channel-Phase nur 1 Rune.',
    channelCount: (state, src, p, n) => (/^bf/.test(src.zone) ? 1 : n) });
  // Astral Heron: Wenn du in einem Zug deine erste Karte spielst und ich an einem Battlefield bin, kostet deine naechste Karte [2][A][A] weniger.
  define('ven-044', { textDe: 'Wenn du deine erste Karte in einem Zug spielst und ich an einem Battlefield bin, kostet deine nächste Karte [2][A][A] weniger.',
    triggers: [{ on: 'played', who: 'you', text: 'First card played: your next card costs [2][A][A] less.', condition: c => c.ev.n === 1 && !!c.card && /^bf/.test(c.card.zone),
      resolve(c) { c.E.addPlMod(c.state, c.controller, { type: 'nextCardDiscount', reduceEnergy: 2, reducePower: 2 }); c.log('The next card costs [2][A][A] less.'); } }] });

})(typeof globalThis !== 'undefined' ? globalThis : this);
