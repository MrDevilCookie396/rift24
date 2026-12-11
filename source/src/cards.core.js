(function (root) { const RB = root.RB = root.RB || {};
  // Kern des Kartenpools: Platzhalter fuer alle 296 OGN-Karten, Runen, Tokens, die 24 Battlefields und die 12 OGN-Legenden.
  // Alles hier ist fertig implementiert (Phase A). Karten der Domaenen (Einheiten, Zauber, Gear, Signature-Zauber) stehen in cards.<domain>.js.
  const C = RB.Cards, DOMAINS = C.DOMAINS, defs = C.defs, H = C.H;
  const { friendly, enemy, atBf, ids, unitAtBf } = H;
  const D = C.define;
  const isUnitDef = c => { const t = defs[c.defId].type; return t === 'unit' || t === 'token'; };

  // ================= Platzhalter fuer alle OGN-Karten (todo) =================
  // Sie tragen Name, Kosten, Tags, Text (englisch) und Schluesselwoerter, aber noch keine Wirkung. validateDeck lehnt sie ab; der Fuzz-Test ignoriert sie.
  for (const row of RB.CardData) C.stub(row[0]);

  // ================= Runen =================
  const RUNE_CODES = { Fury: 'ogn-007', Calm: 'ogn-042', Mind: 'ogn-089', Body: 'ogn-126', Chaos: 'ogn-166', Order: 'ogn-214' };
  for (const d of DOMAINS) D(RUNE_CODES[d], { id: 'rune_' + d.toLowerCase(), textDe: d + '-Rune.' });

  // ================= Tokens =================
  D('ogn-271', { id: 'recruit', textDe: 'Recruit-Token (1 Macht).' });
  D('ogn-274', { id: 'sprite', textDe: 'Sprite-Token (3 Macht, Temporary).' });

  // ================= Battlefields (24) =================
  const bfAt = (c, id) => c.state.battlefields.find(b => b.id === id);
  const hereUnits = (c, id) => c.E.unitsAtZone(c.state, id || c.ev.bf);
  D('ogn-275', { id: 'bf_altar', textDe: 'Wenn du hier hältst: spiele einen Recruit-Token in deiner Basis.',
    triggers: [{ on: 'hold', here: true, text: 'Hold: Recruit token to base.', resolve(c) { c.E.createToken(c.state, c.controller, 'recruit', 'base', { played: true }); } }] });
  D('ogn-276', { id: 'bf_aspirants_climb', textDe: 'Erhöht die zum Sieg nötigen Punkte um 1.', winScoreMod: () => 1 });
  D('ogn-277', { id: 'bf_back_alley_bar', textDe: 'Wenn eine Einheit von hier wegzieht: +1 Macht in diesem Zug.',
    triggers: [{ on: 'move', who: 'any', hereFrom: true, text: 'Unit moves away: +1 Might.', resolve(c) { const u = c.E.getCard(c.state, c.ev.cardId); if (u) c.E.addMod(u, { might: 1, until: 'endOfTurn' }); } }] });
  D('ogn-278', { id: 'bf_bandle_tree', textDe: 'Du darfst hier eine zusätzliche Karte verdeckt legen.', extraHide: (state, src, b) => (src.zone === b.id ? 1 : 0) });
  D('ogn-279', { id: 'bf_fortified', textDe: 'Wenn du hier verteidigst: eine eigene Einheit erhält in diesem Kampf Shield 2.',
    triggers: [{ on: 'defendAt', here: true, text: 'A unit gets Shield 2 this combat.',
      targets: [{ key: 'unit', prompt: 'Choose a defending unit (Shield 2).', min: 1, max: 1, cand: c => ids(hereUnits(c).filter(u => u.controller === c.controller)) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.addMod(u, { keywords: ['Shield 2'], until: 'combat' }); } }] });
  D('ogn-280', { id: 'bf_grove', textDe: 'Wenn du hier hältst: ziehe 1 Karte.', triggers: [{ on: 'hold', here: true, text: 'Hold: Draw 1.', resolve(c) { c.draw(1); } }] });
  D('ogn-281', { id: 'bf_hallowed_tomb', textDe: 'Wenn du hier hältst: du darfst deinen Chosen Champion aus dem Trash in die Champion Zone zurückbringen, falls sie leer ist.',
    triggers: [{ on: 'hold', here: true, text: 'Hold: return a Chosen Champion from your trash to the Champion Zone?',
      condition: c => !c.me.championZone && c.me.trash.some(x => x.chosen),
      steps: [c => { if (!c.me.championZone && c.me.trash.some(x => x.chosen)) c.askMay({ key: 'ret', prompt: 'Return the Chosen Champion to the Champion Zone?' }); },
        c => { if (c.yes('ret')) { const ch = c.me.trash.find(x => x.chosen); if (ch && c.E.toChampionZone(c.state, ch)) c.log('returns ' + c.E.cardName(ch) + ' to the Champion Zone.'); } }] }] });
  D('ogn-282', { id: 'bf_monastery', textDe: 'Wenn du hier eroberst: du darfst einen Buff ausgeben, um 1 Karte zu ziehen.',
    triggers: [{ on: 'conquer', here: true, text: 'Conquer: spend a Buff to draw?', condition: c => friendly(c).some(u => u.buffed),
      steps: [c => { const cands = ids(friendly(c).filter(u => u.buffed)); if (cands.length) c.askCards({ key: 'u', prompt: 'Which Buff do you spend (Draw 1)? (None = do nothing)', candidates: cands, min: 0, max: 1 }); },
        c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (u && c.E.spendBuff(c.state, u)) { c.log('spends the buff of ' + c.E.cardName(u) + '.'); c.draw(1); } }] }] });
  D('ogn-283', { id: 'bf_navori', textDe: 'Wenn du hier hältst: buffe eine Einheit hier.',
    triggers: [{ on: 'hold', here: true, text: 'Hold: Buff a unit here.',
      targets: [{ key: 'unit', prompt: 'Choose a unit here (Buff).', min: 1, max: 1, cand: c => ids(hereUnits(c)) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.buffCard(c.state, u, c.controller); } }] });
  D('ogn-284', { id: 'bf_obelisk', textDe: 'In der ersten Beginning-Phase jedes Spielers channelt dieser Spieler 1 Rune zusätzlich.',
    triggers: [{ on: 'beginning', text: 'First Beginning Phase: channel 1 Rune.', condition: c => !!c.ev.first, resolve(c) { c.E.channel(c.state, c.controller, 1, false); } }] });
  D('ogn-285', { id: 'bf_reavers_row', textDe: 'Wenn du hier verteidigst: du darfst eine eigene Einheit hier in die Basis bewegen.',
    triggers: [{ on: 'defendAt', here: true, text: 'Defend: move a unit to base?',
      targets: [{ key: 'unit', prompt: 'Move a friendly unit here to base (optional).', min: 0, max: 1, cand: c => ids(hereUnits(c).filter(u => u.controller === c.controller && !c.E.blocksMoveToBase(c.state, u))) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.moveUnit(c.state, u, 'base', { effect: true }); } }] });
  D('ogn-286', { id: 'bf_reckoners_arena', textDe: 'Wenn du hier hältst: löse die Conquer-Effekte der Einheiten hier aus.',
    triggers: [{ on: 'hold', here: true, text: 'Hold: trigger the Conquer effects of the units here.', resolve(c) { c.E.fireConquerEffects(c.state, c.controller, c.ev.bf); } }] });
  D('ogn-287', { id: 'bf_sigil', textDe: 'Wenn du hier eroberst: du musst eine deiner Runen recyceln.',
    triggers: [{ on: 'conquer', here: true, text: 'Conquer: recycle a Rune.', resolve(c) { c.E.recycleRune(c.state, c.controller); } }] });
  D('ogn-288', { id: 'bf_startipped', textDe: 'Wenn du hier hältst: du darfst 1 Rune erschöpft channeln.',
    triggers: [{ on: 'hold', here: true, text: 'Hold: channel 1 Rune exhausted?',
      steps: [c => c.askMay({ key: 'ch', prompt: 'Channel a Rune exhausted?' }), c => { if (c.yes('ch')) c.E.channel(c.state, c.controller, 1, true); }] }] });
  D('ogn-289', { id: 'bf_targons_peak', textDe: 'Wenn du hier eroberst: bereite am Ende des Zuges bis zu 2 Runen.',
    triggers: [{ on: 'conquer', here: true, text: 'At end of turn, ready up to 2 Runes.',
      resolve(c) { c.E.addDelayed(c.state, { at: 'endOfTurn', turn: c.state.turn, player: c.controller, kind: 'readyRunes', n: 2 }); c.log('At the end of the turn, up to 2 Runes are readied.'); } }] });
  D('ogn-290', { id: 'bf_arenas_greatest', textDe: 'In der ersten Beginning-Phase jedes Spielers erhält dieser Spieler 1 Punkt.',
    triggers: [{ on: 'beginning', text: 'First Beginning Phase: 1 point.', condition: c => !!c.ev.first, resolve(c) { c.E.addPoints(c.state, c.controller, 1, "The Arena's Greatest"); } }] });
  D('ogn-291', { id: 'bf_candlelit', textDe: 'Wenn du hier eroberst: sieh dir die obersten 2 Karten deines Decks an; recycle beliebige davon, der Rest kommt in gewählter Reihenfolge zurück.',
    triggers: [{ on: 'conquer', here: true, text: 'Look at the top 2 cards, recycle any number, order the rest.',
      steps: [c => {   // "look at" = privat (lookTop); "you may recycle one or both" = optionale Entscheidung (Ja/Nein), dann Auswahl
        const cards = c.E.lookTop(c.state, c.controller, 2); c.mem.ids = ids(cards); if (!cards.length) return;
        c.askMay({ key: 'use', prompt: 'Candlelit Sanctum: recycle one or both of the top ' + cards.length + ' card(s)?', cards: cards.map(x => ({ id: x.id, defId: x.defId })) });
      }, c => {
        if (!(c.mem.ids || []).length) return;
        if (c.yes('use')) { const cards = c.mem.ids.map(id => c.E.getCard(c.state, id)).filter(Boolean);
          c.askCards({ key: 'rec', prompt: 'Candlelit Sanctum: which cards do you recycle (to the bottom of the deck)?', candidates: c.mem.ids, min: 1, max: cards.length, cards: cards.map(x => ({ id: x.id, defId: x.defId })) }); }
      }, c => {
        const all = c.mem.ids || [], rec = c.yes('use') ? (c.mem.rec || []) : [];
        for (const id of rec) { const card = c.E.getCard(c.state, id); if (card && card.zone === 'deck') c.E.recycleCard(c.state, card); }
        if (rec.length) c.log('recycles ' + rec.length + ' card(s) (Candlelit Sanctum).');
        const keep = all.filter(id => !rec.includes(id)); c.mem.keep = keep;
        if (keep.length === 2) c.askOption({ key: 'ord', prompt: 'Order of the cards on top of the deck:', options: keep.map(id => c.E.cardName(c.E.getCard(c.state, id)) + ' top'), cards: keep.map(id => ({ id, defId: c.E.getCard(c.state, id).defId })) });
      }, c => {
        const keep = c.mem.keep || [];
        if (keep.length === 2 && c.mem.ord === 1) { const d = c.me.deck; const a = d[0]; d[0] = d[1]; d[1] = a; }
      }] }] });
  D('ogn-292', { id: 'bf_dreaming_tree', textDe: 'Wenn ein Spieler zum ersten Mal in einem Zug mit einem Zauber eine eigene Einheit hier wählt: dieser Spieler zieht 1 Karte.',
    triggers: [{ on: 'chosen', who: 'any', oncePerTurn: 'player', text: 'Unit here chosen by a spell: Draw 1.',
      condition: c => c.ev.by === 'spell' && c.ev.targetCtrl === c.ev.player && c.ev.bf === c.src.zone, resolve(c) { c.draw(1); } }] });
  D('ogn-293', { id: 'bf_grand_plaza', textDe: 'Wenn du hier hältst und dort 7+ eigene Einheiten hast, gewinnst du das Spiel.',
    triggers: [{ on: 'hold', here: true, text: 'Hold with 7+ units: win.',
      condition: c => hereUnits(c).filter(u => u.controller === c.controller).length >= 7,
      resolve(c) { if (hereUnits(c).filter(u => u.controller === c.controller).length >= 7) { c.log('holds The Grand Plaza with 7+ units and wins the game!'); c.E.winGame(c.state, c.controller); } } }] });
  D('ogn-294', { id: 'bf_trifarian', textDe: 'Einheiten hier haben +1 Macht.', mightMod(state, src, t) { return (t.zone === src.zone && isUnitDef(t)) ? 1 : 0; } });
  D('ogn-295', { id: 'bf_vilemaw', textDe: 'Einheiten können von hier nicht in die Basis ziehen.', blocksMoveToBase: true });
  D('ogn-296', { id: 'bf_void_gate', textDe: 'Zauber und Fähigkeiten verursachen an Einheiten hier 1 Bonusschaden.',
    bonusDamage(state, src, info) { return ((info.kind === 'spell' || info.kind === 'ability') && info.target && info.target.zone === src.zone) ? 1 : 0; } });
  D('ogn-297', { id: 'bf_windswept_hillock', textDe: 'Einheiten hier haben Ganking.', grants: (state, src, t) => (t.zone === src.zone && isUnitDef(t) ? ['Ganking'] : []) });
  D('ogn-298', { id: 'bf_zaun_warrens', textDe: 'Wenn du hier eroberst: wirf 1 Karte ab, dann ziehe 1.',
    triggers: [{ on: 'conquer', here: true, text: 'Conquer: Discard 1, then Draw 1.',
      steps: [c => c.askCards({ key: 'disc', prompt: 'Choose a card in hand to discard.', candidates: ids(c.me.hand), min: 1, max: 1 }),
        c => { const id = (c.mem.disc || [])[0]; if (id) c.E.discard(c.state, c.controller, id); c.draw(1); }] }] });

  // ================= Legenden (12 OGN) =================
  const myTeemos = c => c.me.championZone && c.me.championZone.defId && RB.Engine._.E.cardTags(null, c.me.championZone).indexOf('Teemo') >= 0 ? [c.me.championZone] : [];
  D('ogn-247', { id: 'legend_kaisa', textDe: 'Erschöpfen, Reaction: +1 Power (nur zum Spielen von Zaubern).',
    activated: [{ text: 'Exhaust: +1 Power (spells only).', timing: 'reaction', cost: { exhaust: true }, mana: { power: 1, domain: 'any', spellsOnly: true } }] });
  D('ogn-249', { id: 'legend_volibear', textDe: 'Wenn du eine Mighty-Einheit spielst: du darfst mich erschöpfen, um 1 Rune erschöpft zu channeln.',
    triggers: [{ on: 'played', text: 'Mighty unit played: exhaust to channel 1 Rune exhausted?',
      condition: c => { const u = c.E.getCard(c.state, c.ev.cardId); return c.ev.ctype === 'unit' && !c.card.exhausted && !!u && c.E.isMighty(c.state, u); },
      steps: [c => { if (!c.card.exhausted) c.askMay({ key: 'ch', prompt: 'Exhaust Volibear to channel 1 Rune exhausted?' }); }, c => { if (c.yes('ch') && !c.card.exhausted) { c.card.exhausted = true; c.E.channel(c.state, c.controller, 1, true); } }] }] });
  D('ogn-251', { id: 'legend_jinx', textDe: 'Zu Beginn deiner Beginning-Phase: ziehe 1, falls du höchstens 1 Karte auf der Hand hast.',
    triggers: [{ on: 'beginning', text: 'Beginning: Draw 1 (if you have at most 1 card in hand).', condition: c => c.me.hand.length <= 1, resolve(c) { if (c.me.hand.length <= 1) c.draw(1); } }] });
  D('ogn-253', { id: 'legend_darius', textDe: 'Erschöpfen, Reaction, Legion: +1 Energie.',
    activated: [{ text: 'Exhaust (Legion): +1 Energy.', timing: 'reaction', cost: { exhaust: true }, mana: { energy: 1 }, condition: c => c.legion() }] });
  D('ogn-255', { id: 'legend_ahri', textDe: 'Greift eine gegnerische Einheit ein Battlefield an, das du kontrollierst: -1 Macht in diesem Zug (min. 1).',
    triggers: [{ on: 'attack', who: 'opp', text: 'Attacker gets -1 Might.', condition: c => { const b = c.state.battlefields.find(x => x.id === c.ev.bf); return !!b && b.controller === c.controller; },
      resolve(c) { const u = c.E.getCard(c.state, c.ev.cardId); if (u) c.E.addMod(u, { might: -1, floor: 1, until: 'endOfTurn' }); } }] });
  D('ogn-257', { id: 'legend_leesin', textDe: '[1], Erschöpfen: buffe eine eigene Einheit.',
    activated: [{ text: '[1], Exhaust: Buff a friendly unit.', cost: { exhaust: true, energy: 1 },
      targets: [{ key: 'unit', prompt: 'Choose a friendly unit (Buff).', min: 1, max: 1, cand: c => ids(friendly(c)) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.buffCard(c.state, u, c.controller); } }] });
  D('ogn-259', { id: 'legend_yasuo', textDe: '[2], Erschöpfen: bewege eine eigene Einheit aus ihrer Basis oder in sie.',
    activated: [{ text: '[2], Exhaust: move a friendly unit to or from base.', cost: { exhaust: true, energy: 2 },
      targets: [{ key: 'unit', prompt: 'Choose a friendly unit (base <-> battlefield).', min: 1, max: 1, cand: c => ids(friendly(c).filter(u => u.zone === 'base' || !c.E.blocksMoveToBase(c.state, u))) },
        H.pickDest('unit', (c, u) => u.zone === 'base' ? c.state.battlefields.map(b => b.id) : [], { prompt: 'To which battlefield?', min: 0 })],
      steps: [c => { const u = c.tc('unit')[0]; if (!u) return; if (u.zone === 'base') { const to = (c.choices._dest || [])[0]; if (to && c.E.getBf(c.state, to)) c.E.moveUnit(c.state, u, to, { effect: true }); } else c.E.moveUnit(c.state, u, 'base', { effect: true }); }] }] });
  D('ogn-261', { id: 'legend_leona', textDe: 'Wenn du gegnerische Einheiten betäubst: buffe eine eigene Einheit.',
    triggers: [{ on: 'stun', text: 'Enemy stunned: Buff a friendly unit.', condition: c => c.ev.targetCtrl !== c.controller,
      targets: [{ key: 'unit', prompt: 'Choose a friendly unit (Buff).', min: 1, max: 1, cand: c => ids(friendly(c)) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.buffCard(c.state, u, c.controller); } }] });
  D('ogn-263', { id: 'legend_teemo', textDe: 'Du darfst [1] statt [C] bezahlen, um eine Hidden-Karte verdeckt zu legen. [1], Erschöpfen: nimm eine eigene Teemo-Einheit aus der Champion Zone oder vom Brett auf die Hand.',
    hideCost: () => ({ energy: 1, any: 0 }),
    activated: [{ text: '[1], Exhaust: return a friendly Teemo unit to hand.', cost: { exhaust: true, energy: 1 },
      targets: [{ key: 'unit', prompt: 'Choose a Teemo unit (Champion Zone or board).', min: 1, max: 1,
        cand: c => myTeemos(c).concat(friendly(c).filter(u => u.owner === c.controller && !u.token && RB.Engine._.E.cardTags(null, u).indexOf('Teemo') >= 0)).map(x => x.id) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.moveToHand(c.state, u); c.log('takes ' + c.E.cardName(u) + ' to hand.'); } } }] });
  D('ogn-265', { id: 'legend_viktor', textDe: '[1], Erschöpfen: spiele einen Recruit-Token.',
    activated: [{ text: '[1], Exhaust: play a Recruit token.', cost: { exhaust: true, energy: 1 }, resolve(c) { c.E.createToken(c.state, c.controller, 'recruit', 'base', { played: true }); } }] });
  D('ogn-267', { id: 'legend_missfortune', textDe: 'Erschöpfen: eine Einheit erhält in diesem Zug Ganking.',
    activated: [{ text: 'Exhaust: a unit gets Ganking (turn).', cost: { exhaust: true },
      targets: [{ key: 'unit', prompt: 'Choose a unit (Ganking).', min: 1, max: 1, cand: c => ids(c.E.unitsOnBoard(c.state)) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.addMod(u, { keywords: ['Ganking'], until: 'endOfTurn' }); } }] });
  D('ogn-269', { id: 'legend_sett', textDe: 'Würde eine gebuffte eigene Einheit sterben: du darfst [C] bezahlen, mich erschöpfen und ihren Buff ausgeben, um sie zu heilen, zu erschöpfen und zurückzurufen. Wenn du eroberst: mache mich bereit.',
    replaceDeath(state, src, card, phase) {
      if (src.zone !== 'legend' || src.exhausted || src.controller !== card.controller || !card.buffed) return false;
      const cost = { energy: 0, power: 1, domains: defs[src.defId].domains.slice(), any: 0 };   // [C] = 1 Power einer Legenden-Domaene (Review Phase C)
      if (!RB.Engine._.canPay(state, src.controller, cost, false)) return false;
      if (phase !== 'apply') return { ask: 'Sett: pay 1 Power, exhaust the Legend and spend the buff of ' + RB.Engine._.E.cardName(card) + ' to save the unit (heal, exhaust, recall)?' };
      RB.Engine._.pay(state, src.controller, cost, false); src.exhausted = true;
      const E = RB.Engine._.E; E.spendBuff(state, card); E.saveFromDeath(state, card, 'Sett, The Boss'); return true;
    },
    triggers: [{ on: 'conquer', text: 'Conquer: ready your Legend.', resolve(c) { if (c.card) c.card.exhausted = false; } }] });
})(typeof globalThis !== 'undefined' ? globalThis : this);

