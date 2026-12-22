(function (root) { const RB = root.RB = root.RB || {};
  // Radiance (RAD), Gruppe calm. Jede Karte mit RB.Cards.define('rad-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md ("Radiance") und docs/AGENT_BRIEF_CARDS.md.
  // [Deploy], [Disarm N] und [Show Off] liest cards.js aus dem Kartentext (Beweis-Karten: cards.rad.core.js). Typ-Korrekturen der Rohdaten: docs/RULES_RAD.md, per define(code, { type: ... }).
  // Offene Karten: node tools/todo-cards.js RAD <Gruppe>   (Engine-Wuensche: test/requests/rad.calm.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;
  const nm = (c, u) => c.E.cardName(u);

  const atMyBf = (src, t) => /^bf/.test(src.zone) && t.zone === src.zone;
  const exhaustCost = { key: 'ex', prompt: 'Exhaust a friendly unit (additional cost).', cost: true, costAction: 'exhaust', min: 1, max: 1, cand: c => ids(friendly(c).filter(u => !u.exhausted)) };

  // Consult the Heavens (Zauber): Reaction. Eine Einheit erhaelt Shield 2 in diesem Zug. Predict.
  define('rad-025', { type: 'spell', textDe: 'Reaction. Eine Einheit erhält in diesem Zug Shield 2. Predict.',
    targets: [unitAny(1, 'Consult the Heavens: choose a unit (Shield 2).')],
    steps: [c => { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { keywords: ['Shield 2'], until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' Shield 2 (this turn).'); } }].concat(H.predictSteps(1, 'p')) });
  // Iridescent Avian: [T]: Buff eine Einheit; hat sie schon einen Buff, stattdessen +2 Macht in diesem Zug.
  define('rad-027', { textDe: 'Erschöpfen: Buffe eine Einheit. Hat sie bereits einen Buff, erhält sie stattdessen +2 Macht in diesem Zug.',
    activated: [{ text: 'Exhaust: Buff a unit (if it already has a Buff: +2 Might this turn).', cost: { exhaust: true }, targets: [unitAny(1, 'Iridescent Avian: choose a unit.')],
      resolve(c) { const u = c.tc('unit')[0]; if (!u) return;
        if (u.buffed) { c.E.addMod(u, { might: 2, until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' +2 Might (already buffed).'); } else { c.E.buffCard(c.state, u, c.controller); c.log('gives ' + nm(c, u) + ' a buff.'); } } }] });
  // Ki Burst: Aktion. Zusatzkosten: erschoepfe eine eigene Einheit. Betaeube eine Einheit.
  define('rad-028', { textDe: 'Aktion. Zusatzkosten: erschöpfe eine eigene Einheit. Betäube eine Einheit.',
    targets: [exhaustCost, unitAny(1, 'Ki Burst: choose a unit (Stun).')],
    resolve(c) { const u = c.tc('unit')[0]; if (u && c.E.stunCard(c.state, u, c.controller)) c.log('stuns ' + nm(c, u) + '.'); } });
  // Life from Stone: Reaction. Zusatzkosten: erschoepfe eine eigene Einheit. Ziehe 1 und channele 1 Rune erschoepft.
  define('rad-029', { textDe: 'Reaction. Zusatzkosten: erschöpfe eine eigene Einheit. Ziehe 1 Karte und channele 1 Rune erschöpft.',
    targets: [exhaustCost], resolve(c) { c.draw(1); c.E.channel(c.state, c.controller, 1, true); } });
  // Sanctum Conservator: Wenn du eine Karte mit Energiekosten 7+ spielst, mache mich bereit.
  define('rad-030', { textDe: 'Wenn du eine Karte mit Energiekosten 7 oder mehr spielst, mache mich bereit.',
    triggers: [{ on: 'played', who: 'you', text: 'Card with Energy cost 7+ played: Ready me.', condition: c => c.ev.energyCost >= 7 && !!c.card,
      resolve(c) { if (c.card && c.E.readyCard(c.state, c.card, c.controller)) c.log('readies ' + nm(c, c.card) + ' ready.'); } }] });
  // Stoic Ferryman: Shield 3. Wenn du mich an ein Battlefield spielst, darfst du eine andere eigene Einheit hier in die Basis bewegen.
  define('rad-031', { textDe: 'Shield 3. Wenn du mich an ein Battlefield spielst, darfst du eine andere eigene Einheit hier in deine Basis bewegen.',
    triggers: [{ on: 'play', text: 'Played to a battlefield: another friendly unit here may move to base.', condition: c => c.ev.to !== 'base',
      targets: [{ key: 'u', prompt: 'Stoic Ferryman: move another friendly unit here to base (optional).', min: 0, max: 1, cand: c => ids(c.E.unitsAtZone(c.state, c.ev.to).filter(u => u.controller === c.controller && u.id !== c.src.id)) }],
      resolve(c) { const u = c.tc('u')[0]; if (u && c.E.moveUnit(c.state, u, 'base')) c.log('moves ' + nm(c, u) + ' to base.'); } }] });
  // Battle Preparations: Reaction. Show Off ein Gear. Eine Einheit erhaelt +2 Macht in diesem Zug. Hast du gezeigt, mache bis zu 2 Runen bereit.
  define('rad-032', { textDe: 'Reaction. Show Off: ein Gear. Eine Einheit erhält +2 Macht in diesem Zug. Wenn du etwas gezeigt hast, mache bis zu 2 Runen bereit.',
    targets: [unitAny(1, 'Battle Preparations: choose a unit (+2 Might).')],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: 2, until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' +2 Might.'); }
      if (c.showed().length) { let n = 0; for (const r of c.me.runes) if (n < 2 && r.exhausted) { r.exhausted = false; n++; } c.log('readies ' + n + ' rune(s) ready.'); } } });
  // Command: Attack: Waehle eines - bewege ein eigenes Gear mit [Deploy] an ein Battlefield; oder sieh dir die obersten 5 Karten an, du darfst ein Gear zeigen und ziehen, recycle den Rest.
  define('rad-033', { type: 'spell', textDe: 'Wähle eines: Bewege ein eigenes Gear mit Deploy an ein Battlefield; oder sieh dir die obersten 5 Karten deines Decks an, du darfst ein Gear daraus zeigen und auf die Hand nehmen, recycle den Rest.',
    modes: [{ text: 'Move a friendly gear with Deploy to a battlefield',
        targets: [{ key: 'gear', prompt: 'Command: Attack: choose a friendly gear with Deploy.', min: 1, max: 1, cand: c => ids(c.E.gearOnBoard(c.state).filter(g => RB.ally(g.controller, c.controller) && defs[g.defId].keywords.Deploy)) },
          H.pickBf({ prompt: 'Command: Attack: to which battlefield is the gear moved?', verb: 'Move gear to' })],
        steps: [
          c => { const g = c.tc('gear')[0], bf = c.bfPick('bf'); if (g && bf && g.zone !== bf) { c.E.moveGear(c.state, g, bf); c.log('moves ' + nm(c, g) + ' to ' + c.E.bfName(c.state, bf) + '.'); } }] },
      { text: 'Look at the top 5 cards, reveal a gear and draw it, recycle the rest',
        steps: [c => { const top = c.E.peekTop(c.state, c.controller, 5); c.mem.all = top.map(x => x.id); if (!top.length) return;
            const gears = top.filter(x => defs[x.defId].type === 'gear').map(x => x.id);
            c.askCards({ key: 'g', prompt: 'Command: Attack: reveal a gear and take it to your hand (optional). The rest is recycled.', candidates: gears, min: 0, max: 1, cards: top.map(x => ({ id: x.id, defId: x.defId })) }); },
          c => { const pick = (c.mem.g || [])[0];
            if (pick) { const g = c.E.getCard(c.state, pick); if (g && g.zone === 'deck') { c.E.moveToHand(c.state, g); c.E.announceReveal(c.state, c.controller, [g], 'deck'); } }
            let n = 0; for (const id of c.mem.all || []) { if (id === pick) continue; const x = c.E.getCard(c.state, id); if (x && x.zone === 'deck') { c.E.recycleCard(c.state, x); n++; } }
            if (n) c.log('recycles ' + n + ' card(s).'); }] }] });
  // Hunker Down: Reaction. Mache eine eigene Einheit bereit. Sie kann sich in diesem Zug nicht bewegen. Ziehe 1.
  define('rad-034', { textDe: 'Reaction. Mache eine eigene Einheit bereit. Sie kann sich in diesem Zug nicht bewegen. Ziehe 1 Karte.',
    targets: [friendlyUnit], resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.readyCard(c.state, u, c.controller); c.E.addMod(u, { cantMove: true, until: 'endOfTurn' }); c.log('readies ' + nm(c, u) + ' ready (cannot move).'); } c.draw(1); } });
  // Invigorating Bloom (Gear): Wenn du dies spielst, +3 Macht fuer eine eigene Einheit. Erschoepfe eine eigene Mighty-Einheit, [T]: Ziehe 1.
  define('rad-035', { type: 'gear', textDe: 'Wenn du dies spielst, erhält eine eigene Einheit +3 Macht in diesem Zug. Erschöpfe eine eigene Mighty-Einheit, Erschöpfen: Ziehe 1 Karte.',
    triggers: [{ on: 'play', text: 'Played: a friendly unit gets +3 Might.', targets: [Object.assign({}, friendlyUnit, { prompt: 'Invigorating Bloom: choose a friendly unit (+3 Might).' })],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: 3, until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' +3 Might.'); } } }],
    activated: [{ text: 'Exhaust, exhaust a friendly Mighty unit: Draw 1 card.', cost: { exhaust: true },
      targets: [{ key: 'mighty', prompt: 'Invigorating Bloom: exhaust a friendly Mighty unit.', cost: true, costAction: 'exhaust', min: 1, max: 1, cand: c => ids(friendly(c).filter(u => !u.exhausted && c.E.isMighty(c.state, u))) }],
      resolve(c) { c.draw(1); } }] });
  // Storm Raptor: Deflect. Wenn eine betaeubte gegnerische Einheit hier stirbt, ziehe 1.
  define('rad-036', { textDe: 'Deflect. Wenn hier eine betäubte gegnerische Einheit stirbt, ziehe 1 Karte.',
    triggers: [{ on: 'death', who: 'any', text: 'Stunned enemy unit died here: Draw 1.',
      condition: c => { if (!c.src || c.ev.ctype !== 'unit' || !c.ev.stunned || c.ev.zone !== c.src.zone) return false; const d = c.E.getCard(c.state, c.ev.cardId); return !!d && RB.foe(d.controller, c.controller); },
      resolve(c) { c.draw(1); c.log('draws 1 card.'); } }] });
  // Watchful Curator: Deine Gear haben [Deflect].
  define('rad-037', { textDe: 'Deine Gear haben Deflect.', grants: (state, src, t) => (EE().isGear(t) && t.controller === src.controller ? ['Deflect'] : null) });
  // Ephemeral Ward (Gear): Deine Einheiten haben +2 Macht. Wenn du eine Einheit spielst, toete dies.
  const wardKill = { text: 'Unit played: kill Ephemeral Ward.', resolve(c) { if (c.card) { c.E.kill(c.state, c.card); c.log('kills ' + nm(c, c.card) + '.'); } } };
  define('rad-039', { type: 'gear', textDe: 'Deine Einheiten haben +2 Macht. Wenn du eine Einheit spielst, töte dies.',
    mightMod: (state, src, t) => (EE().isUnit(t) && t.controller === src.controller ? 2 : 0),
    triggers: [Object.assign({ on: 'played', who: 'you', condition: c => c.ev.ctype === 'unit' }, wardKill), Object.assign({ on: 'tokenPlayed', who: 'you' }, wardKill)] });
  // Heartening Soul: Wenn du mich spielst, mache eine eigene Legende bereit. Eigene Legenden haben "[T]: a unit gets +3 Might this turn."
  define('rad-040', { textDe: 'Wenn du mich spielst, mache eine eigene Legende bereit. Deine Legenden haben: „Erschöpfen: Eine Einheit erhält +3 Macht in diesem Zug.“',
    triggers: [{ on: 'play', text: 'Played: ready a friendly Legend.', resolve(c) { const l = c.me.legend; if (l && c.E.readyCard(c.state, l, c.controller)) c.log('readies ' + nm(c, l) + ' ready.'); } }],
    grantsActivated: { to: (state, src, host) => defs[host.defId].type === 'legend' && RB.ally(host.controller, src.controller),
      abilities: [{ text: 'Exhaust: a unit gets +3 Might this turn.', cost: { exhaust: true }, targets: [unitAny(1, 'Heartening Soul: choose a unit (+3 Might).')],
        resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: 3, until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' +3 Might.'); } } }] } });
  // Orianna, Exquisite: Shield. Ich verursache keinen Kampfschaden, ausser hier ist ein eigenes Gear.
  define('rad-042', { textDe: 'Shield. Ich verursache keinen Kampfschaden, außer hier liegt ein eigenes Gear.',
    // "Gear here": Deploy-Gear am Battlefield, Gear in der Basis (Basis-Einheit) und angelegtes Equipment an Einheiten hier (Ort des Equipments = Ort der Einheit)
    suppressCombatDamage: (state, src, unit) => unit.id === src.id && !EE().gearOnBoard(state).some(g => { if (RB.foe(g.controller, src.controller)) return false; const host = g.attachedTo ? EE().getCard(state, g.attachedTo) : null; return (host ? host.zone : g.zone) === src.zone; }) });
  // Riven, Broken Blade: Wenn ich erschoepft werde, waehle eine in diesem Zug noch nicht gewaehlte Option.
  const RIVEN = ['Buff me.', 'Spend my Buff: Stun an enemy unit.', 'Spend my Buff: Ready me.'];
  const rivenKey = (c, i) => 'riven:' + c.src.id + ':' + i;
  const rivenFree = c => [0, 1, 2].filter(i => !c.E.turnFlag(c.state, rivenKey(c, i)) && (i === 0 || (c.card && c.card.buffed)) && (i !== 1 || enemy(c).length > 0));   // 'Spend my Buff' options need a Buff (and a target for Stun)
  define('rad-043', { textDe: 'Wenn ich erschöpft werde, wähle eine Option, die in diesem Zug noch nicht gewählt wurde: Buffe mich; oder gib meinen Buff aus, um eine gegnerische Einheit zu betäuben; oder gib meinen Buff aus, um mich bereit zu machen.',
    triggers: [{ on: 'exhausted', who: 'self', text: 'I become exhausted: choose an option (once per turn).', condition: c => rivenFree(c).length > 0,
      steps: [c => { const av = rivenFree(c); c.mem.av = av; c.askOption({ key: 'm', prompt: 'Riven: choose an option (only once per turn).', options: av.map(i => RIVEN[i]) }); },
        c => { const i = c.mem.av[c.mem.m || 0]; if (i === undefined) return; c.mem.pick = i; c.E.setTurnFlag(c.state, rivenKey(c, i), 1);
          if (i === 1 && c.card && c.card.buffed) c.askCards({ key: 't', prompt: 'Riven: choose an enemy unit (Stun).', candidates: ids(enemy(c)), min: 1, max: 1 }); },
        c => { const i = c.mem.pick, me = c.card; if (!me) return;
          if (i === 0) { if (c.E.buffCard(c.state, me, c.controller)) c.log('Buffs itself.'); }
          else if (i === 1) { const t = c.E.getCard(c.state, (c.mem.t || [])[0]); if (t && me.buffed && c.E.spendBuff(c.state, me)) { c.E.stunCard(c.state, t, c.controller); c.log('spends the buff and stuns ' + nm(c, t) + '.'); } }
          else if (i === 2) { if (me.buffed && c.E.spendBuff(c.state, me)) { c.E.readyCard(c.state, me, c.controller); c.log('spends the Buff and readies itself.'); } } }] }] });
  // Hunting Blind (Gear, [Deploy]): Wenn du dies spielst, darfst du eine gegnerische Einheit zu diesem Battlefield bewegen. Eigene Einheiten hier haben Shield 2.
  define('rad-044', { type: 'gear', textDe: 'Deploy. Wenn du dies spielst, darfst du eine gegnerische Einheit zu diesem Battlefield bewegen. Eigene Einheiten hier haben Shield 2.',
    grants: (state, src, t) => (EE().isUnit(t) && RB.ally(t.controller, src.controller) && atMyBf(src, t) ? ['Shield 2'] : null),
    triggers: [{ on: 'play', text: 'Played: an enemy unit may be moved here.',
      targets: [{ key: 'foe', prompt: 'Hunting Blind: move an enemy unit to this battlefield (optional).', min: 0, max: 1, cand: c => ids(enemy(c).filter(u => u.zone !== c.ev.to)) }],
      resolve(c) { const u = c.tc('foe')[0]; if (u && c.E.moveUnit(c.state, u, c.ev.to)) c.log('moves ' + nm(c, u) + ' to ' + c.E.bfName(c.state, c.ev.to) + '.'); } }] });
  // K'Sante, Dauntless: Shield. Wenn ich angreife oder verteidige, verdopple das Shield einer eigenen Einheit hier in diesem Zug.
  const ksante = on => ({ on, who: 'self', text: 'I ' + (on === 'attack' ? 'attack' : 'defend') + ': double the Shield of a friendly unit here.',
    targets: [{ key: 'u', prompt: 'K\'Sante: choose a friendly unit here (double its Shield).', min: 1, max: 1, cand: c => ids(c.E.unitsAtZone(c.state, c.ev.bf).filter(u => RB.ally(u.controller, c.controller))) }],
    resolve(c) { const u = c.tc('u')[0]; if (!u) return; const sh = c.E.hasKeyword(c.state, u, 'Shield'), n = sh === true ? 1 : (sh || 0);
      if (n > 0) { c.E.addMod(u, { keywords: ['Shield ' + n], until: 'endOfTurn' }); c.log('doubles the Shield of ' + nm(c, u) + ' (' + n + ' -> ' + 2 * n + ').'); } } });
  define('rad-045', { textDe: 'Shield. Wenn ich angreife oder verteidige, verdopple das Shield einer eigenen Einheit hier in diesem Zug.', triggers: [ksante('attack'), ksante('defend')] });
  // Resplendent Rostrum (Gear): [T]: Ziehe 1 und channele 1 Rune erschoepft. Wenn ich erschoepft werde, +3 Macht fuer eine eigene Einheit.
  define('rad-046', { type: 'gear', textDe: 'Erschöpfen: Ziehe 1 Karte und channele 1 Rune erschöpft. Wenn ich erschöpft werde, erhält eine eigene Einheit +3 Macht in diesem Zug.',
    activated: [{ text: 'Exhaust: Draw 1 card and channel 1 Rune exhausted.', cost: { exhaust: true }, resolve(c) { c.draw(1); c.E.channel(c.state, c.controller, 1, true); } }],
    triggers: [{ on: 'exhausted', who: 'self', text: 'I become exhausted: a friendly unit gets +3 Might.', targets: [Object.assign({}, friendlyUnit, { prompt: 'Resplendent Rostrum: choose a friendly unit (+3 Might).' })],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: 3, until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' +3 Might.'); } } }] });

})(typeof globalThis !== 'undefined' ? globalThis : this);
