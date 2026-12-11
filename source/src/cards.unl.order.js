(function (root) { const RB = root.RB = root.RB || {};
  // Unleashed (UNL), Gruppe order. Jede Karte mit RB.Cards.define('unl-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md und docs/AGENT_BRIEF_CARDS.md.
  // Offene Karten: node tools/todo-cards.js UNL <Gruppe>   (Engine-Wuensche: test/requests/unl.order.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;   // Engine-Helfer fuer statische Hooks

  const T4 = ['Bird', 'Cat', 'Dog', 'Poro'];
  const isT4 = u => RB.Engine._.E.cardTags(null, u).some(t => T4.indexOf(t) >= 0);

  // Bandle Soldier: [Level 3][>] Ich komme bereit ins Spiel.
  define('unl-151', { textDe: 'Level 3: Ich komme bereit ins Spiel.', entersReady: (state, p) => EE().hasLevel(state, p, 3) });
  // Black Rose Dignitary: Assault. Deathknell: channele 1 Rune erschoepft.
  define('unl-152', { textDe: 'Assault. Deathknell: Channele 1 Rune erschöpft.',
    triggers: [{ on: 'death', deathknell: true, text: 'I die: channel 1 Rune exhausted.', resolve(c) { c.E.channel(c.state, c.controller, 1, true); } }] });
  // Carrion Dredger: Deathknell: spiele einen Bird-Token in deine Basis.
  define('unl-153', { textDe: 'Deathknell: Spiele einen Bird-Token (1 Macht, Deflect) in deine Basis.',
    triggers: [{ on: 'death', deathknell: true, text: 'I die: Bird token to base.', resolve(c) { c.E.createToken(c.state, c.controller, 'bird', 'base', { played: true }); c.log('plays a Bird token to base.'); } }] });
  // Crimson Pigeons: +2 Macht, solange ich mit einer anderen Einheit angreife.
  define('unl-154', { textDe: '+2 Macht, solange ich mit einer anderen Einheit angreife.',
    mightMod: (state, src, t) => (t === src && src.attacking && EE().unitsOnBoard(state).some(u => u !== src && u.attacking && u.controller === src.controller) ? 2 : 0) });
  // Heroic Charge: Eine eigene Einheit +1 Macht (Zug) und betaeube eine gegnerische Einheit an ihrem Ort.
  define('unl-155', { textDe: 'Aktion. Eine eigene Einheit erhält +1 Macht in diesem Zug und eine gegnerische Einheit an ihrem Ort wird betäubt.',
    targets: [{ key: 'unit', prompt: 'Choose a friendly unit (+1 Might) at a location with an enemy unit.', min: 1, max: 1,
        cand: c => ids(atBf(friendly(c)).filter(u => c.E.unitsAtZone(c.state, u.zone).some(x => x.controller !== c.controller))) },
      { key: 'foe', prompt: 'Choose an enemy unit at the same location (Stun).', min: 1, max: 1,
        cand: c => { const u = c.E.getCard(c.state, (c.choices.unit || [])[0]); return u ? ids(c.E.unitsAtZone(c.state, u.zone).filter(x => x.controller !== c.controller))
          : ids(atBf(enemy(c)).filter(x => friendly(c).some(f => f.zone === x.zone))); } }],   // ohne Wahl (Legalitaetspruefung): Obermenge
    resolve(c) { const u = c.tc('unit')[0], f = c.tc('foe')[0];
      if (u) { c.E.addMod(u, { might: 1, until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' +1 Might (this turn).'); }
      if (f && (!u || f.zone === u.zone)) { c.E.stunCard(c.state, f, c.controller); c.log('stuns ' + c.E.cardName(f) + '.'); } } });
  // Loyal Poro: Deathknell: Wenn ich nicht allein gestorben bin, ziehe 1.
  define('unl-156', { textDe: 'Deathknell: Wenn ich nicht allein gestorben bin, ziehe 1.',
    triggers: [{ on: 'death', deathknell: true, text: 'I die: Draw 1 if I was not alone.', condition: c => !c.ev.alone, resolve(c) { c.draw(1); } }] });
  // Scrutinizing Sergeant: Wenn du mich spielst, erhalte 1 XP fuer jede eigene Einheit.
  define('unl-157', { textDe: 'Wenn du mich spielst, erhalte 1 XP für jede eigene Einheit.',
    triggers: [{ on: 'play', text: 'I am played: 1 XP for each friendly unit.', resolve(c) { const n = friendly(c).length; if (n) c.E.gainXP(c.state, c.controller, n, 'Scrutinizing Sergeant'); } }] });
  // Soul Harvest: Toete eine Einheit auf einem Battlefield mit Macht 3 oder weniger.
  define('unl-159', { textDe: 'Töte eine Einheit auf einem Battlefield mit Macht 3 oder weniger.',
    targets: [{ key: 'unit', prompt: 'Choose a unit at a battlefield with Might 3 or less.', min: 1, max: 1, cand: c => ids(atBf(c.E.unitsOnBoard(c.state)).filter(u => c.E.getMight(c.state, u) <= 3)) }],
    resolve(c) { const u = c.tc('unit')[0]; if (u && u.zone !== 'base' && c.E.getMight(c.state, u) <= 3) { c.E.kill(c.state, u); c.log('kills ' + c.E.cardName(u) + '.'); } } });
  // Ultrasoft Poro: [T]: Spiele zwei Bird-Tokens (nur an einem Battlefield).
  define('unl-160', { textDe: 'Erschöpfen: Spiele zwei Bird-Tokens (1 Macht, Deflect). Nur an einem Battlefield nutzbar.',
    activated: [{ text: 'Exhaust: play two Bird tokens.', cost: { exhaust: true }, condition: c => !!c.card && c.card.zone !== 'base',
      resolve(c) { for (let i = 0; i < 2; i++) c.E.createToken(c.state, c.controller, 'bird', 'base', { played: true }); c.log('plays two Bird tokens to base.'); } }] });
  // Divining Shells: Vision. Aktion: Kill this, [T]: Eine Einheit +2 Macht (Zug).
  define('unl-161', { textDe: 'Vision. Aktion: Töte dies, erschöpfe: Eine Einheit erhält +2 Macht in diesem Zug.',
    triggers: [{ on: 'play', vision: true, text: 'Vision: look at the top card; you may recycle it.',
      steps: [c => { const top = c.E.peekTop(c.state, c.controller, 1)[0]; if (!top) return; c.mem.top = top.id;
          c.askOption({ key: 'rec', prompt: 'Vision: Top card is ' + c.E.cardName(top) + '. Recycle?', options: ['Keep on top', 'Recycle (to the bottom of the deck)'], cards: [{ id: top.id, defId: top.defId }] }); },
        c => { const x = c.mem.top && c.E.getCard(c.state, c.mem.top); if (c.mem.rec === 1 && x && x.zone === 'deck') { c.E.recycleCard(c.state, x); c.log('recycles the top card of their deck (Vision).'); } }] }],
    activated: [{ text: 'Kill this, exhaust: a unit gets +2 Might (turn).', cost: { exhaust: true, killSelf: true }, targets: [unitAny(1)],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: 2, until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' +2 Might (this turn).'); } } }] });
  // Enthralling Protector: Hunt. Gib 2 XP aus: Buffe mich.
  define('unl-162', { textDe: 'Hunt. Gib 2 XP aus: Buffe mich.',
    activated: [{ text: 'Spend 2 XP: Buff me.', cost: { xp: 2 }, condition: c => !!c.card && !c.card.buffed, resolve(c) { if (c.card && c.E.buffCard(c.state, c.card, c.controller) !== false) c.log('Buffs itself.'); } }] });
  // Safety Inspector: Optional 3 XP als Zusatzkosten. Beim Spielen toetet jeder Spieler eine eigene Einheit (du nicht, wenn bezahlt).
  define('unl-164', { textDe: 'Du darfst 3 XP als Zusatzkosten zahlen. Wenn du mich spielst, tötet jeder Spieler eine eigene Einheit. Hast du die Zusatzkosten bezahlt, tötest du keine.',
    extraCost: { xp: 3 },
    triggers: [{ on: 'play', text: 'I am played: each player kills one of their own units.',
      steps: [c => { if (c.paid || c.ev.extra) return; const own = ids(friendly(c)); if (own.length) c.askCards({ key: 'me', prompt: 'Safety Inspector: choose a friendly unit that dies.', candidates: own, min: 1, max: 1 }); },
        c => { const own = ids(c.E.unitsOnBoard(c.state).filter(u => u.controller === c.oppIdx)); if (own.length) c.askCards({ key: 'foe', player: c.oppIdx, prompt: 'Safety Inspector: choose a friendly unit that dies.', candidates: own, min: 1, max: 1 }); },
        c => { for (const id of (c.mem.me || []).concat(c.mem.foe || [])) { const u = c.E.getCard(c.state, id); if (u && c.E.isUnit(u) && u.zone !== 'trash') { c.E.kill(c.state, u); c.log('kills ' + c.E.cardName(u) + '.'); } } }] }] });
  // Shadow's Call: Eigene Einheit ohne Temporary erhaelt Temporary. Ziehe 2.
  define('unl-165', { textDe: 'Wähle eine eigene Einheit ohne Temporary. Sie erhält Temporary. Ziehe 2.',
    targets: [{ key: 'unit', prompt: 'Choose a friendly unit without Temporary.', min: 1, max: 1, cand: c => ids(friendly(c).filter(u => !c.E.hasKeyword(c.state, u, 'Temporary'))) }],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { keywords: ['Temporary'], until: 'permanent' }); c.log('gives ' + c.E.cardName(u) + ' Temporary.'); c.draw(2); } } });
  // Starhound: Wenn du mich spielst, nimm einen Bird/Cat/Dog/Poro aus deinem Trash auf die Hand.
  define('unl-167', { textDe: 'Wenn du mich spielst, nimm einen Bird, Cat, Dog oder Poro aus deinem Trash auf die Hand.',
    triggers: [{ on: 'play', text: 'I am played: return a Bird/Cat/Dog/Poro from your trash to hand.',
      steps: [c => { const cand = c.me.trash.filter(x => defs[x.defId].type === 'unit' && isT4(x)); if (cand.length) c.askCards({ key: 'r', prompt: 'Starhound: choose a Bird, Cat, Dog or Poro from your trash.', candidates: ids(cand), min: 1, max: 1, cards: cand.map(x => ({ id: x.id, defId: x.defId })) }); },
        c => { const x = (c.mem.r || []).map(id => c.E.getCard(c.state, id))[0]; if (x && x.zone === 'trash') { c.E.moveToHand(c.state, x); c.log('takes ' + c.E.cardName(x) + ' from the trash to hand.'); } }] }] });
  // Galio, Indefatigable: Deflect, Tank. Ich verursache keinen Kampfschaden.
  define('unl-171', { textDe: 'Deflect. Tank. Ich verursache keinen Kampfschaden.', noCombatDamage: true });
  // Sacrifice: Reaction. Zusatzkosten: toete eine eigene Mighty-Einheit. Ziehe 2 und channele 1 Rune erschoepft.
  define('unl-173', { textDe: 'Reaction. Zusatzkosten: Töte eine eigene Mighty-Einheit. Ziehe 2 und channele 1 Rune erschöpft.',
    targets: [{ key: 'sac', cost: true, costAction: 'kill', prompt: 'Additional cost: kill a friendly Mighty unit.', min: 1, max: 1, cand: c => ids(friendly(c).filter(u => c.E.isMighty(c.state, u))) }],
    resolve(c) { c.draw(2); c.E.channel(c.state, c.controller, 1, true); } });
  // Tactical Retreat: Reaction. Das naechste Mal, dass die Einheit in diesem Zug sterben wuerde: heilen, erschoepfen, zurueckrufen.
  define('unl-175', { textDe: 'Reaction. Wähle eine eigene Einheit. Wenn sie in diesem Zug das nächste Mal sterben würde, wird sie stattdessen geheilt, erschöpft und zurückgerufen.', targets: [friendlyUnit],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { replaceDeath: true, why: 'Tactical Retreat', until: 'endOfTurn' }); c.log('protects ' + c.E.cardName(u) + ' from the next death (Tactical Retreat).'); } } });
  // Vi, Peacekeeper: Ambush. Wenn ich angreife, betaeube eine gegnerische Einheit hier.
  define('unl-176', { textDe: 'Ambush. Wenn ich angreife, betäube eine gegnerische Einheit hier.',
    triggers: [{ on: 'attack', text: 'I attack: Stun an enemy unit here.',
      targets: [{ key: 'foe', prompt: 'Vi: choose an enemy unit here (Stun).', min: 1, max: 1, cand: c => (c.card ? ids(c.E.unitsAtZone(c.state, c.card.zone).filter(u => u.controller !== c.controller)) : []) }],
      resolve(c) { const f = c.tc('foe')[0]; if (f) { c.E.stunCard(c.state, f, c.controller); c.log('stuns ' + c.E.cardName(f) + '.'); } } }] });
  // Poppy, Defender of the Meek: Optional 3 XP; dann kostet sie 3 weniger. Ambush, Tank.
  define('unl-178', { textDe: 'Du darfst 3 XP als Zusatzkosten zahlen; dann koste ich [3] weniger. Ambush. Tank.', extraCost: { xp: 3 }, costMod: c => (c.paid ? { energy: -3 } : null) });
  // Rift Herald: Wenn ich mich zu einem Battlefield bewege: oberste 3 ansehen, eine Einheit darf aufgedeckt und gezogen werden, Rest recyceln. Deathknell: Einheit aus der Hand in die Basis, ohne Energiekosten.
  define('unl-179', { textDe: 'Wenn ich mich zu einem Battlefield bewege: Sieh dir die obersten 3 Karten an, du darfst eine Einheit aufdecken und ziehen, recycele den Rest. Deathknell: Spiele eine Einheit aus deiner Hand in die Basis, ohne ihre Energiekosten.',
    triggers: [{ on: 'move', text: 'I move to a battlefield: look at the top 3 cards.', condition: c => c.ev.to !== 'base',
        steps: [c => { const top = c.E.peekTop(c.state, c.controller, 3); c.mem.all = top.map(x => x.id); const u = top.filter(x => defs[x.defId].type === 'unit');
            c.askCards({ key: 'pick', prompt: 'Rift Herald: may you reveal a unit and draw it?', candidates: ids(u), min: 0, max: 1, cards: top.map(x => ({ id: x.id, defId: x.defId })) }); },
          c => { const pick = (c.mem.pick || [])[0];
            if (pick) { const x = c.E.getCard(c.state, pick); if (x && x.zone === 'deck') { c.E.moveToHand(c.state, x); c.E.announceReveal(c.state, c.controller, [x], 'deck'); } }
            for (const id of c.mem.all || []) { const x = c.E.getCard(c.state, id); if (x && x.zone === 'deck' && id !== pick) c.E.recycleCard(c.state, x); } }] },
      { on: 'death', deathknell: true, text: 'I die: play a unit from your hand to base (ignoring Energy cost).',
        steps: [c => { const cand = c.me.hand.filter(x => defs[x.defId].type === 'unit' && c.canPlay(x, { to: 'base', ignoreEnergy: true }));
            if (cand.length) c.askCards({ key: 'u', prompt: 'Rift Herald: choose a unit from your hand (ignore its Energy cost).', candidates: ids(cand), min: 1, max: 1, cards: cand.map(x => ({ id: x.id, defId: x.defId })) }); },
          c => { const x = (c.mem.u || []).map(id => c.E.getCard(c.state, id))[0]; if (x && x.zone === 'hand') c.playFree(x, { to: 'base', ignoreEnergy: true }); }] }] });
  // The Ruination: Toete alle Einheiten.
  define('unl-180', { textDe: 'Töte alle Einheiten.', resolve(c) { for (const u of c.E.unitsOnBoard(c.state).slice()) c.E.kill(c.state, u); c.log('kills all units.'); } });

})(typeof globalThis !== 'undefined' ? globalThis : this);
