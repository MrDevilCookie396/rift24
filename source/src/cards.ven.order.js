(function (root) { const RB = root.RB = root.RB || {};
  // Vendetta (VEN), Gruppe order. Jede Karte mit RB.Cards.define('ven-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md ("Vendetta") und docs/AGENT_BRIEF_CARDS.md.
  // [Empower]-Kosten, [Flow]-Kosten und "[Empowered][>] I have +N [S] / [Keywords]" liest cards.js aus dem Kartentext; die Beweis-Karten stehen in cards.ven.core.js.
  // Offene Karten: node tools/todo-cards.js VEN <Gruppe>   (Engine-Wuensche: test/requests/ven.order.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;   // Engine-Helfer fuer statische Hooks (grants, mightMod, costAura ... bekommen kein ctx)
  const isBf = z => /^bf\d$/.test(z);
  const here = (state, src) => (isBf(src.zone) ? EE().unitsAtZone(state, src.zone) : []);
  const otherFriends = (state, src) => here(state, src).filter(u => u !== src && u.controller === src.controller);
  const isChaos = x => defs[x.defId].domains.indexOf('Chaos') >= 0;

  // Dragon Form: Basis-Macht einer Einheit wird 5 (Differenz zur aufgedruckten Macht als Mod; Buff, Ausruestung usw. kommen obendrauf). Flow aus dem Text.
  define('ven-116', { textDe: 'Wähle eine Einheit. Ihre Basis-Macht wird in diesem Zug 5. Flow [3] (aus dem Trash spielbar, danach verbannt).', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; c.E.addMod(u, { might: 5 - (defs[u.defId].might || 0), until: 'endOfTurn' }); c.log('sets the base Might of ' + c.E.cardName(u) + ' to 5 this turn.'); } });
  // Disciple of Shen: Hidden; Shield 3, solange ich an einem Battlefield mit genau einer anderen eigenen Einheit bin.
  define('ven-117', { textDe: 'Hidden. Ich habe Shield 3, solange ich an einem Battlefield mit genau einer anderen eigenen Einheit bin.',
    grants: (state, src, t) => (t === src && otherFriends(state, src).length === 1 ? ['Shield 3'] : []) });
  define('ven-118', { textDe: 'Tank.' });
  // Keeper of Law: kostet [2][C] weniger, wenn du ein Battlefield kontrollierst, an dem genau zwei Einheiten (beliebiger Spieler) sind.
  define('ven-119', { textDe: 'Ich koste [2][C] weniger, wenn du ein Battlefield kontrollierst, an dem genau zwei Einheiten sind.',
    costMod: c => (c.state.battlefields.some(b => b.controller === c.controller && c.E.unitsAtZone(c.state, b.id).length === 2) ? { energy: -2, power: -1 } : null) });
  // Masa: optionale Zusatzkosten [C]; hat man sie bezahlt, betaeubt der Spielen-Trigger eine gegnerische Einheit an einem Battlefield.
  define('ven-120', { textDe: 'Du darfst als Zusatzkosten [C] bezahlen. Wenn du mich spielst und die Zusatzkosten bezahlt hast, betäube eine gegnerische Einheit an einem Battlefield.',
    extraCost: { power: 1 },
    triggers: [{ on: 'play', text: 'I am played (additional cost paid): Stun an enemy unit.', condition: c => !!c.ev.extra,
      targets: [{ key: 'unit', prompt: 'Masa: choose an enemy unit at a battlefield (Stun).', min: 1, max: 1, cand: c => ids(atBf(enemy(c))) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.stunCard(c.state, u, c.controller); c.log('stuns ' + c.E.cardName(u) + '.'); } } }] });
  // Reluctant Leader: Wenn du eine andere Einheit spielst (auch Token-Einheit), +2 Macht in diesem Zug.
  const leaderBuff = c => { if (c.card) { c.E.addMod(c.card, { might: 2, until: 'endOfTurn' }); c.log('gets +2 Might this turn.'); } };
  define('ven-121', { textDe: 'Wenn du eine andere Einheit spielst, erhalte ich +2 Macht in diesem Zug.',
    triggers: [{ on: 'played', who: 'you', text: 'You play another unit: +2 Might.', condition: c => !!c.card && c.ev.ctype === 'unit' && c.ev.cardId !== c.card.id, resolve: leaderBuff },
      { on: 'tokenPlayed', who: 'you', text: 'You play another unit (token): +2 Might.', condition: c => !!c.card && c.ev.cardId !== c.card.id, resolve: leaderBuff }] });
  define('ven-122', { textDe: 'Empower [2]. Empowered: Ich habe +1 Macht und Deflect 2.' });
  define('ven-123', { textDe: 'Ambush.' });
  define('ven-124', { textDe: 'Empower – töte eine eigene Einheit. Empowered: Ich habe +2 Macht.' });
  // Hungry Wolf: [C]: mich bereit machen und +1 Macht (nur wenn du diesen Zug eine gegnerische Einheit gewaehlt hast, einmal pro Zug).
  define('ven-125', { textDe: '[C]: Mache mich bereit, +1 Macht in diesem Zug. Nur, wenn du in diesem Zug eine gegnerische Einheit gewählt hast, einmal pro Zug.',
    activated: [{ text: '[C]: Ready me and +1 Might this turn.', cost: { power: 1, domains: ['Order'] }, oncePerTurn: true,
      condition: c => c.E.chosenThisTurn(c.state, c.controller, { enemy: true }) > 0,
      resolve(c) { if (!c.card) return; c.E.readyCard(c.state, c.card, c.controller); c.E.addMod(c.card, { might: 1, until: 'endOfTurn' }); c.log('readies itself and gets +1 Might this turn.'); } }] });
  // Lacerate: Empowered -> disempower; dann toeten, wenn Macht <= 3. Flow aus dem Text.
  define('ven-127', { textDe: 'Wähle eine Einheit. Ist sie Empowered, entempowere sie. Töte sie dann, wenn sie 3 Macht oder weniger hat. Flow [4][C][C].', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; if (c.E.isEmpowered(u)) c.E.disempower(c.state, u, c.controller);
      if (c.E.getMight(c.state, u) <= 3) { c.log('kills ' + c.E.cardName(u) + '.'); c.E.kill(c.state, u); } } });
  // Sacred Protector: verursacht keinen Kampfschaden, ausser an einem Battlefield mit genau einer anderen eigenen Einheit.
  define('ven-129', { textDe: 'Ich verursache keinen Kampfschaden, außer ich bin an einem Battlefield mit genau einer anderen eigenen Einheit.',
    suppressCombatDamage: (state, src, u) => u === src && !(isBf(src.zone) && otherFriends(state, src).length === 1) });
  // Aurok General: Empowered: deine Empowered-Einheiten haben +2 Macht (auch ich).
  define('ven-130', { textDe: 'Empower [3][C]. Empowered: Deine Einheiten, die Empowered sind, haben +2 Macht (auch ich).',
    mightMod: (state, src, t) => (EE().isEmpowered(src) && t.controller === src.controller && EE().isUnit(t) && EE().isEmpowered(t) ? 2 : 0) });
  // Decree of Unity: Toete eine gegnerische Chaos-Einheit oder ein gegnerisches Chaos-Gear.
  define('ven-131', { textDe: 'Töte eine gegnerische Chaos-Einheit oder ein gegnerisches Chaos-Gear.',
    targets: [{ key: 'tgt', prompt: 'Choose an enemy Chaos unit or an enemy Chaos gear.', min: 1, max: 1,
      cand: c => ids(c.E.unitsOnBoard(c.state).concat(c.E.gearOnBoard(c.state)).filter(x => RB.foe(x.controller, c.controller) && isChaos(x))) }],
    resolve(c) { const t = c.tc('tgt')[0]; if (t && RB.foe(t.controller, c.controller) && isChaos(t)) { c.log('kills ' + c.E.cardName(t) + '.'); c.E.kill(c.state, t); } } });
  // Glowstone: Empower [A][A]. Disempower, [T]: Spieler waehlt, er uebernimmt Kontrolle und ruft es zurueck. Am Ende deines Zuges: toete es, 5 Schaden an alle deine Einheiten.
  define('ven-133', { textDe: 'Empower [A][A]. Entempowere dies, Erschöpfen: Wähle einen Spieler. Er übernimmt die Kontrolle und ruft es zurück. Am Ende deines Zuges: Töte dies und füge allen deinen Einheiten 5 Schaden zu.',
    activated: [{ text: 'Disempower, Exhaust: a player of your choice takes control.', cost: { exhaust: true, disempower: true },
      steps: [c => c.askOption({ key: 'pl', prompt: 'Glowstone: which player takes control?', options: c.E.playerChoices(c.state, c.controller) }),
        c => { const g = c.card, p = (c.controller + (c.mem.pl || 0)) % c.state.players.length; if (g && RB.foe(g.controller, p) && c.E.takeControl(c.state, g, p)) c.log('gives Glowstone to the opponent.'); }] }],
    triggers: [{ on: 'endOfTurn', who: 'you', text: 'End of turn: Glowstone dies, 5 damage to all your units.',
      resolve(c) { if (c.card) c.E.kill(c.state, c.card); for (const u of friendly(c)) c.damage(u, 5); c.log('Glowstone explodes: 5 damage to all friendly units.'); } }] });
  // Kayle, Justified: bis zu dreimal Empowered (+2 Macht je Stufe); ab dreimal Deflect 3 und Ganking.
  define('ven-134', { textDe: 'Empower [3]. Ich kann bis zu dreimal Empowered werden. Ich habe +2 Macht je Empowerung. Bin ich dreimal Empowered, habe ich Deflect 3 und Ganking.',
    mightMod: (state, src, t) => (t === src ? 2 * (src.empowered || 0) : 0),
    grants: (state, src, t) => (t === src && (src.empowered || 0) >= 3 ? ['Deflect 3', 'Ganking'] : []) });
  // Kennen, Keeper of Balance: Wenn du mich spielst oder ich angreife, darfst du [2] zahlen, um eine Einheit zu betaeuben; +2 Macht, solange hier eine betaeubte gegnerische Einheit ist.
  const kennenStun = { text: 'Kennen: pay [2] to Stun a unit?', condition: c => c.canPay({ energy: 2 }),
    targets: [{ key: 'unit', prompt: 'Kennen: choose up to one unit (Stun, [2] on resolution).', min: 0, max: 1, cand: c => ids(c.E.unitsOnBoard(c.state)) }],
    steps: [c => { if (c.t('unit').length) c.askMay({ key: 'm', prompt: 'Know: Pay [2] to stun ' + c.E.cardName(c.tc('unit')[0]) + '?' }); },
      c => { const u = c.tc('unit')[0]; if (u && c.yes('m') && c.pay({ energy: 2 })) { c.E.stunCard(c.state, u, c.controller); c.log('pays [2] and stuns ' + c.E.cardName(u) + '.'); } }] };
  define('ven-135', { textDe: 'Hidden. Wenn du mich spielst oder ich angreife, darfst du [2] zahlen, um eine Einheit zu betäuben. Solange hier eine betäubte gegnerische Einheit ist, habe ich +2 Macht.',
    triggers: [Object.assign({ on: 'play' }, kennenStun), Object.assign({ on: 'attack' }, kennenStun)],
    mightMod: (state, src, t) => (t === src && EE().unitsAtZone(state, src.zone).some(u => RB.foe(u.controller, src.controller) && u.stunned) ? 2 : 0) });
  // Ambessa: Empowered: Assault 2 (aus dem Text) und beim Angriff toete eine gegnerische Einheit hier mit weniger Macht als ich.
  define('ven-136', { textDe: 'Empower [1][C][C]. Empowered: Ich habe Assault 2. Empowered: Wenn ich angreife, töte eine gegnerische Einheit hier mit weniger Macht als ich.',
    triggers: [{ on: 'attack', text: 'I attack (Empowered): kill an enemy unit with less Might.', condition: c => !!c.card && c.E.isEmpowered(c.card),
      targets: [{ key: 'unit', prompt: 'Ambessa: choose an enemy unit here with less Might than Ambessa (kill).', min: 1, max: 1,
        cand: c => ids(c.E.unitsAtZone(c.state, c.src.zone).filter(u => RB.foe(u.controller, c.controller) && c.E.getMight(c.state, u) < c.E.getMight(c.state, c.src))) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u && c.card && c.E.getMight(c.state, u) < c.E.getMight(c.state, c.card)) { c.log('kills ' + c.E.cardName(u) + '.'); c.E.kill(c.state, u); } } }] });
  // Shen: Shield (Text); beim Halten mit genau einer anderen eigenen Einheit hier: 1 Punkt.
  define('ven-138', { textDe: 'Shield. Wenn ich halte und genau eine andere eigene Einheit hier ist, punktest du 1 Punkt.',
    triggers: [{ on: 'hold', text: 'I hold (exactly one other friendly unit here): 1 point.', condition: c => !!c.card && otherFriends(c.state, c.card).length === 1,
      resolve(c) { c.E.addPoints(c.state, c.controller, 1, 'Shen'); } }] });


  // ---- Engine-Abschluss: Restkarten (Order) ----
  // Ki Barrier: Reaction. Verhindere die naechsten 7 Schaden an einer Einheit in diesem Zug (Gegner duerfen Extra-Kampfschaden zuweisen).
  define('ven-126', { textDe: 'Reaction. Verhindere in diesem Zug die nächsten 7 Schaden, die einer Einheit zugefügt würden.',
    targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; c.E.addMod(u, { preventAmount: 7, until: 'endOfTurn' }); c.log('protects ' + c.E.cardName(u) + ': the next 7 damage is prevented.'); } });
  // Fallen Feline: Beim Spielen nenne einen Zauber. Solange ich an einem Battlefield bin, duerfen Gegner keine Zauber mit diesem Namen spielen.
  const spellNames = () => { const s = {}; for (const d of Object.values(defs)) if (d.type === 'spell' && d.code) s[d.name] = 1; return Object.keys(s).sort(); };
  define('ven-132', { textDe: 'Wenn du mich spielst, nenne einen Zauber. Solange ich an einem Battlefield bin, dürfen Gegner keine Zauber mit diesem Namen spielen.',
    playBlockCard: (state, src, p, card) => !!src.named && RB.foe(src.controller, p) && /^bf/.test(src.zone) && defs[card.defId].type === 'spell' && defs[card.defId].name === src.named,
    triggers: [{ on: 'play', text: 'I am played: name a spell.',
      steps: [c => { const names = spellNames(); c.askOption({ key: 'n', prompt: 'Fallen Feline: name a spell.', options: names }); },
        c => { const names = spellNames(); if (c.card && names[c.mem.n || 0]) { c.card.named = names[c.mem.n || 0]; c.log('names "' + c.card.named + '“.'); } }] }] });
  // Shady Spectacles: Equip [1][C]. Beim Anlegen waehle eine andere eigene Einheit: Die ausgeruestete Einheit wird zu einer Kopie davon, solange das Gear angelegt ist.
  define('ven-137', { textDe: 'Equip [1][C]. Beim Anlegen wähle eine andere eigene Einheit: Die ausgerüstete Einheit wird zu einer Kopie dieser Einheit, solange dies angelegt ist.',
    equipTriggers: [{ on: 'attach', who: 'self', text: 'Shady Spectacles attached: choose another friendly unit (copy).',
      condition: c => { const g = c.E.getCard(c.state, c.ev.gearId); return !!g && g.defId === C.byCode['ven-137'].id && !!c.card; },
      targets: [{ key: 'u', prompt: 'Shady Spectacles: choose another friendly unit to copy.', min: 1, max: 1, cand: c => ids(friendly(c).filter(u => !c.card || u.id !== c.card.id)) }],
      resolve(c) { const u = c.tc('u')[0], g = c.E.getCard(c.state, c.ev.gearId); if (!u || !c.card || !g || g.attachedTo !== c.card.id) return; c.E.setCopy(c.state, c.card, u.defId, g.id); c.log('makes ' + c.E.cardName(c.card) + ' become a copy of ' + c.E.cardName(u) + ''); } }] });

})(typeof globalThis !== 'undefined' ? globalThis : this);
