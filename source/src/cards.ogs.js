(function (root) { const RB = root.RB = root.RB || {};
  // Proving-Grounds-Karten (OGS) und die 24 darin enthaltenen OGN-Karten, unveraendert aus Phase 1 (nur Registrierung ueber RB.Cards.register).
  // Jede Karte traegt ihren Kartencode (code), damit sie den Platzhalter aus cards.core.js ersetzt. Vision wird von der Engine selbst ausgefuehrt.
  const C = RB.Cards, DOMAINS = C.DOMAINS, defs = C.defs;
  const CODES = {"annie_stubborn":"ogs-010-024","annie_fiery":"ogs-001-024","tibbers":"ogs-018-024","gust":"ogn-169","flash":"ogs-011-024","incinerate":"ogs-003-024","morbid_return":"ogn-170","mystic_poro":"ogn-171","pouty_poro":"ogn-013","traveling_merchant":"ogn-185","sneaky_deckhand":"ogn-176","disintegrate":"ogn-005","maddened_marauder":"ogn-191","sai_scout":"ogn-174","firestorm":"ogs-002-024","garen_commander":"ogs-013-024","garen_rugged":"ogs-007-024","confront":"ogn-129","daring_poro":"ogn-210","back_to_back":"ogn-206","crackshot_corsair":"ogn-130","faithful_manufactor":"ogn-211","first_mate":"ogn-132","noxian_drummer":"ogn-222","vanguard_sergeant":"ogn-219","dune_drake":"ogn-131","petty_officer":"ogn-215","decisive_strike":"ogs-024-024","recruit_the_vanguard":"ogs-015-024","vanguard_attendant":"ogs-016-024","stupefy":"ogn-095","ravenbloom_student":"ogn-103","eager_apprentice":"ogn-084","lecturing_yordle":"ogn-087","falling_comet":"ogn-085","blast_of_power":"ogs-012-024","singularity":"ogn-105","mega_mech":"ogn-088","final_spark":"ogs-022-024","yi_meditative":"ogs-004-024","yi_honed":"ogs-009-024","en_garde":"ogn-046","meditation":"ogn-048","mobilize":"ogn-134","stalwart_poro":"ogn-052","cannon_barrage":"ogn-127","wielder_of_water":"ogn-055","highlander":"ogs-020-024","playful_phantom":"ogn-049","gentlemens_duel":"ogs-008-024","zephyr_sage":"ogs-005-024","stormclaw_ursine":"ogn-137","mountain_drake":"ogn-142","legend_annie":"ogs-017-024","legend_garen":"ogs-023-024","legend_lux":"ogs-021-024","legend_yi":"ogs-019-024","lux_crownguard":"ogs-014-024","lux_illuminated":"ogs-006-024"};
  const add = d => C.register(Object.assign({ code: CODES[d.id] }, d));
  const unit = (id, name, domains, energy, power, might, o) => add(Object.assign({ id, name, type: 'unit', domains, energy, power, might }, o));
  const spell = (id, name, domains, energy, power, o) => add(Object.assign({ id, name, type: 'spell', domains, energy, power, might: null }, o));
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = C.H;

  // ================= Legenden =================
  add({ id: 'legend_annie', name: 'Annie, Dark Child', type: 'legend', supertypes: ['Champion'], domains: ['Fury', 'Chaos'], tags: ['Annie'],
    textDe: 'Am Ende deines Zuges: bereite bis zu 2 Runen.',
    triggers: [{ on: 'endOfTurn', text: 'End of turn: ready up to 2 Runes.', resolve(c) {
      let n = 0; for (const r of c.me.runes) { if (n < 2 && r.exhausted) { r.exhausted = false; n++; } }
      c.log('readies ' + n + ' rune(s) ready (Annie, Dark Child).');
    } }] });
  add({ id: 'legend_garen', name: 'Garen, Might of Demacia', type: 'legend', supertypes: ['Champion'], domains: ['Body', 'Order'], tags: ['Garen'],
    textDe: 'Wenn du eroberst und dort 4+ eigene Einheiten hast: ziehe 2 Karten.',
    triggers: [{ on: 'conquer', text: 'Conquer with 4+ units: Draw 2.',
      condition: c => c.E.unitsAtZone(c.state, c.ev.bf).filter(u => RB.ally(u.controller, c.controller)).length >= 4,
      resolve(c) { if (c.E.unitsAtZone(c.state, c.ev.bf).filter(u => RB.ally(u.controller, c.controller)).length >= 4) c.draw(2); } }] });
  add({ id: 'legend_lux', name: 'Lux, Lady of Luminosity', type: 'legend', supertypes: ['Champion'], domains: ['Mind', 'Order'], tags: ['Lux'],
    textDe: 'Wenn du einen Zauber spielst, der 5+ kostet: ziehe 1 Karte.',
    triggers: [{ on: 'spellPlayed', text: 'Spell with cost 5+: Draw 1.', condition: c => c.ev.cost >= 5, resolve(c) { c.draw(1); } }] });
  add({ id: 'legend_yi', name: 'Master Yi, Wuju Bladesman', type: 'legend', supertypes: ['Champion'], domains: ['Calm', 'Body'], tags: ['Master Yi'],
    textDe: 'Verteidigt eine eigene Einheit allein, erhält sie +2 Macht.',
    mightMod(state, src, t) {
      if (!t.defending || RB.foe(t.controller, src.owner)) return 0;
      const b = state.battlefields.find(x => x.id === t.zone); if (!b) return 0;
      return b.units.filter(u => RB.ally(u.controller, t.controller) && u.defending).length === 1 ? 2 : 0;
    } });

  // ================= Annie (Fury/Chaos) =================
  unit('annie_stubborn', 'Annie, Stubborn', ['Chaos'], 4, 1, 3, { supertypes: ['Champion'], tags: ['Annie', 'Noxus'],
    textDe: 'Wenn du sie spielst: nimm einen Zauber aus deinem Trash auf die Hand.',
    triggers: [{ on: 'play', text: 'Return a spell from your trash to your hand.',
      targets: [{ key: 'spell', prompt: 'Choose a spell from your trash.', min: 1, max: 1, cand: c => c.me.trash.filter(x => defs[x.defId].type === 'spell').map(x => x.id) }],
      resolve(c) { const card = c.tc('spell')[0]; if (card) { c.E.moveToHand(c.state, card); c.log('takes ' + c.E.cardName(card) + ' from the trash to hand.'); } } }] });
  unit('annie_fiery', 'Annie, Fiery', ['Fury'], 5, 1, 4, { supertypes: ['Champion'], tags: ['Annie', 'Noxus'],
    textDe: 'Deine Zauber und Fähigkeiten verursachen 1 Bonusschaden pro Schadensinstanz.',
    bonusDamage(state, src, info) { return (info.controller === src.controller && (info.kind === 'spell' || info.kind === 'ability') && src.zone !== 'hand') ? 1 : 0; } });
  unit('tibbers', 'Tibbers, Annie', ['Fury', 'Chaos'], 8, 2, 7, { supertypes: ['Signature'], tags: ['Annie'],
    textDe: 'Wenn du ihn spielst: 3 Schaden an alle Einheiten auf Battlefields.',
    triggers: [{ on: 'play', text: '3 damage to all units at battlefields.', resolve(c) {
      for (const u of atBf(c.E.unitsOnBoard(c.state))) c.damage(u, 3);
      c.log('Tibbers deals 3 damage to all units at battlefields.');
    } }] });
  spell('gust', 'Gust', ['Chaos'], 1, 0, { keywords: { Reaction: true },
    textDe: 'Reaction: Eine Einheit auf einem Battlefield mit Macht 3 oder weniger geht auf die Hand ihres Besitzers.',
    targets: [{ key: 'unit', prompt: 'Choose a unit with Might 3 or less at a battlefield.', min: 1, max: 1, cand: c => ids(atBf(c.E.unitsOnBoard(c.state))).filter(id => c.E.getMight(c.state, c.E.getCard(c.state, id)) <= 3) }],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.returnToHand(c.state, u); c.log(c.E.cardName(u) + ' returns to hand.'); } } });
  spell('flash', 'Flash', ['Chaos'], 2, 0, { keywords: { Reaction: true },
    textDe: 'Reaction: Bewege bis zu 2 eigene Einheiten in die Basis.',
    targets: [{ key: 'units', prompt: 'Choose up to 2 friendly units at battlefields.', min: 1, max: 2, cand: c => ids(atBf(friendly(c))).filter(id => !c.E.blocksMoveToBase(c.state, c.E.getCard(c.state, id))) }],
    resolve(c) { for (const u of c.tc('units')) c.E.moveUnit(c.state, u, 'base', { effect: true }); } });
  spell('incinerate', 'Incinerate', ['Fury'], 2, 0, { keywords: { Action: true },
    textDe: 'Action: 2 Schaden an eine Einheit auf einem Battlefield.', targets: [unitAtBf],
    resolve(c) { const u = c.tc('unit')[0]; if (u) c.damage(u, 2); } });
  spell('morbid_return', 'Morbid Return', ['Chaos'], 2, 0, { keywords: { Action: true },
    textDe: 'Action: Nimm eine Einheit aus deinem Trash auf die Hand.',
    targets: [{ key: 'unit', prompt: 'Choose a unit from your trash.', min: 1, max: 1, cand: c => c.me.trash.filter(x => defs[x.defId].type === 'unit').map(x => x.id) }],
    resolve(c) { const u = c.tc('unit')[0]; if (u && u.zone === 'trash') { c.E.moveToHand(c.state, u); c.log('takes ' + c.E.cardName(u) + ' from the trash to hand.'); } } });
  unit('mystic_poro', 'Mystic Poro', ['Chaos'], 2, 0, 2, { keywords: { Vision: true }, tags: ['Poro'],
    textDe: 'Vision: Beim Spielen oberste Deckkarte ansehen, darf recycelt werden.',  });
  unit('pouty_poro', 'Pouty Poro', ['Fury'], 2, 0, 2, { keywords: { Deflect: 1 }, tags: ['Poro'],
    textDe: 'Deflect: Gegner zahlen 1 zusätzliche Power, um sie als Ziel zu wählen.' });
  unit('traveling_merchant', 'Traveling Merchant', ['Chaos'], 2, 0, 2, { tags: ['Bilgewater'],
    textDe: 'Wenn sie sich bewegt: wirf 1 Karte ab, dann ziehe 1.',
    triggers: [{ on: 'move', text: 'Discard 1, then Draw 1.', steps: [c => {
      c.askCards({ key: 'disc', prompt: 'Choose a card in hand to discard.', candidates: ids(c.me.hand), min: 1, max: 1 });
    }, c => {
      const id = (c.mem.disc || [])[0]; if (id) c.E.discard(c.state, c.controller, id);
      c.draw(1);
    }] }] });
  unit('sneaky_deckhand', 'Sneaky Deckhand', ['Chaos'], 3, 0, 2, { openBattlefield: true, tags: ['Pirate', 'Bilgewater'],
    textDe: 'Darf auf ein offenes Battlefield gespielt werden.' });
  spell('disintegrate', 'Disintegrate', ['Fury'], 4, 0, { keywords: { Action: true },
    textDe: 'Action: 3 Schaden an eine Einheit auf einem Battlefield. Tötet das sie, ziehe 1.', targets: [unitAtBf],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; c.damage(u, 3); if (u.damage > 0 && u.damage >= c.E.getMight(c.state, u)) c.draw(1); } });
  unit('maddened_marauder', 'Maddened Marauder', ['Chaos'], 5, 0, 4, { keywords: { Tank: true }, tags: ['Pirate', 'Bilgewater'],
    textDe: 'Tank. Wenn du sie spielst: bewege eine Einheit von einem Battlefield in ihre Basis.',
    triggers: [{ on: 'play', text: 'Move a unit from a battlefield to its base.',
      targets: [{ key: 'unit', prompt: 'Choose a unit at a battlefield.', min: 1, max: 1, cand: c => ids(atBf(c.E.unitsOnBoard(c.state))).filter(id => !c.E.blocksMoveToBase(c.state, c.E.getCard(c.state, id))) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.moveUnit(c.state, u, 'base', { effect: true }); } }] });
  unit('sai_scout', 'Sai Scout', ['Chaos'], 6, 0, 5, { keywords: { Vision: true }, openBattlefield: true, tags: ['Shurima'],
    textDe: 'Vision. Darf auf ein offenes Battlefield gespielt werden.',  });
  spell('firestorm', 'Firestorm', ['Fury'], 6, 1, {
    textDe: 'Wähle ein Battlefield: 3 Schaden an alle gegnerischen Einheiten dort.',
    targets: [{ key: 'bf', prompt: 'Choose a battlefield with enemy units.', min: 1, max: 1, cand: c => c.state.battlefields.filter(b => b.units.some(u => RB.foe(u.controller, c.controller))).map(b => b.id) }],
    resolve(c) { const id = c.t('bf')[0]; if (!id) return; for (const u of c.E.unitsAtZone(c.state, id).filter(x => RB.foe(x.controller, c.controller))) c.damage(u, 3); } });

  // ================= Garen (Body/Order) =================
  unit('garen_commander', 'Garen, Commander', ['Order'], 6, 1, 5, { supertypes: ['Champion'], tags: ['Elite', 'Garen', 'Demacia'],
    textDe: 'Andere eigene Einheiten am selben Ort haben +1 Macht.',
    mightMod(state, src, t) { return (t !== src && RB.ally(t.controller, src.controller) && src.zone !== 'hand' && t.zone === src.zone && defs[t.defId].type === 'unit') ? 1 : 0; } });
  unit('garen_rugged', 'Garen, Rugged', ['Body'], 6, 1, 5, { supertypes: ['Champion'], keywords: { Assault: 2, Shield: 2 }, tags: ['Elite', 'Garen', 'Demacia'],
    textDe: 'Assault 2, Shield 2: +2 Macht als Angreifer bzw. Verteidiger.' });
  spell('confront', 'Confront', ['Body'], 2, 0, { keywords: { Action: true },
    textDe: 'Action: Einheiten, die du in diesem Zug spielst, kommen bereit ins Spiel. Ziehe 1.',
    resolve(c) { c.me.enterReady = true; c.draw(1); } });
  unit('daring_poro', 'Daring Poro', ['Order'], 2, 0, 2, { keywords: { Assault: 1 }, tags: ['Poro'], textDe: 'Assault: +1 Macht als Angreifer.' });
  spell('back_to_back', 'Back to Back', ['Order'], 3, 0, { keywords: { Reaction: true },
    textDe: 'Reaction: Zwei eigene Einheiten erhalten je +2 Macht in diesem Zug.',
    targets: [{ key: 'units', prompt: 'Choose two friendly units.', min: 2, max: 2, cand: c => ids(friendly(c)) }],
    resolve(c) { for (const u of c.tc('units')) c.E.addMod(u, { might: 2, until: 'endOfTurn' }); } });
  unit('crackshot_corsair', 'Crackshot Corsair', ['Body'], 3, 0, 3, { tags: ['Pirate', 'Bilgewater'],
    textDe: 'Wenn sie angreift: 1 Schaden an eine gegnerische Einheit dort.',
    triggers: [{ on: 'attack', text: '1 damage to an enemy unit here.',
      targets: [{ key: 'unit', prompt: 'Choose an enemy unit here.', min: 1, max: 1, cand: c => c.card ? ids(c.E.unitsAtZone(c.state, c.card.zone).filter(u => RB.foe(u.controller, c.controller))) : [] }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.damage(u, 1); } }] });
  unit('faithful_manufactor', 'Faithful Manufactor', ['Order'], 3, 0, 2, { tags: ['Piltover'],
    textDe: 'Wenn du sie spielst: spiele einen Recruit-Token (1 Macht) an ihren Ort.',
    triggers: [{ on: 'play', text: 'Play a Recruit token.', resolve(c) { if (c.card) c.E.createToken(c.state, c.controller, 'recruit', c.card.zone, { played: true }); } }] });
  unit('first_mate', 'First Mate', ['Body'], 3, 0, 3, { tags: ['Pirate', 'Bilgewater'],
    textDe: 'Wenn du sie spielst: bereite eine andere Einheit.',
    triggers: [{ on: 'play', text: 'Ready another unit.',
      targets: [{ key: 'unit', prompt: 'Choose another friendly unit.', min: 1, max: 1, cand: c => ids(friendly(c)).filter(id => !c.card || id !== c.card.id) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { u.exhausted = false; c.log('readies ' + c.E.cardName(u) + ' ready.'); } } }] });
  unit('noxian_drummer', 'Noxian Drummer', ['Order'], 3, 0, 3, { tags: ['Trifarian', 'Noxus'],
    textDe: 'Wenn sie sich auf ein Battlefield bewegt: spiele dort einen Recruit-Token.',
    triggers: [{ on: 'move', text: 'Play a Recruit token at the battlefield.', condition: c => c.ev.to !== 'base',
      resolve(c) { c.E.createToken(c.state, c.controller, 'recruit', c.ev.to, { played: true }); } }] });
  unit('vanguard_sergeant', 'Vanguard Sergeant', ['Order'], 4, 0, 4, { tags: ['Elite', 'Demacia'], textDe: 'Keine Fähigkeit.' });
  unit('dune_drake', 'Dune Drake', ['Body'], 5, 0, 5, { tags: ['Dragon', 'Shurima'],
    textDe: 'Wenn sie angreift: +2 Macht in diesem Zug, falls dort eine bereite gegnerische Einheit steht.',
    triggers: [{ on: 'attack', text: '+2 Might (ready enemy unit here).',
      condition: c => !!c.card && c.E.unitsAtZone(c.state, c.card.zone).some(u => RB.foe(u.controller, c.controller) && !u.exhausted),
      resolve(c) { if (c.card && c.E.unitsAtZone(c.state, c.card.zone).some(u => RB.foe(u.controller, c.controller) && !u.exhausted)) c.E.addMod(c.card, { might: 2, until: 'endOfTurn' }); } }] });
  unit('petty_officer', 'Petty Officer', ['Order'], 5, 0, 5, { keywords: { Assault: 1 }, tags: ['Pirate', 'Bilgewater'], textDe: 'Assault: +1 Macht als Angreifer.' });
  spell('decisive_strike', 'Decisive Strike, Garen', ['Body', 'Order'], 5, 1, { supertypes: ['Signature'], keywords: { Action: true }, tags: ['Garen'],
    textDe: 'Action: Alle eigenen Einheiten erhalten +2 Macht in diesem Zug.',
    resolve(c) { for (const u of friendly(c)) c.E.addMod(u, { might: 2, until: 'endOfTurn' }); } });
  spell('recruit_the_vanguard', 'Recruit the Vanguard', ['Order'], 6, 0, { keywords: { Action: true },
    textDe: 'Action: Spiele vier Recruit-Token (Basis oder eigene Battlefields).',
    steps: [c => {
      const m = c.mem; m.n = m.n || 0;
      if (m.loc !== undefined) { c.E.createToken(c.state, c.controller, 'recruit', m.locs[m.loc], { played: true }); m.loc = undefined; m.n++; }
      if (m.n >= 4) return;
      m.locs = ['base'].concat(c.state.battlefields.filter(b => b.controller === c.controller).map(b => b.id));
      if (m.locs.length === 1) { c.E.createToken(c.state, c.controller, 'recruit', 'base', { played: true }); m.n++; return 'repeat'; }
      c.askOption({ key: 'loc', prompt: 'Recruit-Token ' + (m.n + 1) + '/4: Where to?', options: m.locs.map(l => l === 'base' ? 'Base' : 'Battlefield ' + c.E.bfName(c.state, l)) });
      return 'repeat';
    }] });
  unit('vanguard_attendant', 'Vanguard Attendant', ['Order'], 6, 1, 5, { enterReady: true, tags: ['Elite', 'Demacia'], textDe: 'Kommt bereit ins Spiel.' });

  // ================= Lux (Order/Mind) =================
  unit('lux_crownguard', 'Lux, Crownguard', ['Order'], 4, 0, 2, { supertypes: ['Champion'], tags: ['Lux', 'Demacia'],
    textDe: 'Erschöpfen, Reaction: +2 Energie, nur zum Spielen von Zaubern (keine Kette).',
    activated: [{ text: 'Exhaust: +2 Energy (spells only).', timing: 'reaction', cost: { exhaust: true }, mana: { energy: 2, spellsOnly: true },
      resolve(c) { c.me.pool.spellEnergy = (c.me.pool.spellEnergy || 0) + 2; c.log('exhausts Lux, Crownguard: +2 Energy for spells.'); } }] });
  unit('lux_illuminated', 'Lux, Illuminated', ['Mind'], 6, 1, 5, { supertypes: ['Champion'], tags: ['Lux', 'Demacia'],
    textDe: 'Wenn du einen Zauber mit Kosten 5+ spielst: +3 Macht in diesem Zug.',
    triggers: [{ on: 'spellPlayed', text: '+3 Might (spell with cost 5+).', condition: c => c.ev.cost >= 5,
      resolve(c) { if (c.card) c.E.addMod(c.card, { might: 3, until: 'endOfTurn' }); } }] });
  spell('stupefy', 'Stupefy', ['Mind'], 1, 0, { keywords: { Reaction: true },
    textDe: 'Reaction: Eine Einheit erhält -1 Macht in diesem Zug (mindestens 1). Ziehe 1.', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.addMod(u, { might: -1, floor: 1, until: 'endOfTurn' }); c.draw(1); } });
  unit('ravenbloom_student', 'Ravenbloom Student', ['Mind'], 2, 0, 2, { tags: ['Noxus'],
    textDe: 'Wenn du einen Zauber spielst: +1 Macht in diesem Zug.',
    triggers: [{ on: 'spellPlayed', text: '+1 Might (spell played).', resolve(c) { if (c.card) c.E.addMod(c.card, { might: 1, until: 'endOfTurn' }); } }] });
  unit('eager_apprentice', 'Eager Apprentice', ['Mind'], 3, 0, 3, { tags: ['Piltover'],
    textDe: 'Solange sie auf einem Battlefield ist: deine Zauber kosten 1 Energie weniger (mind. 1).',
    spellDiscount(state, src) { return src.zone !== 'base' ? 1 : 0; } });
  unit('lecturing_yordle', 'Lecturing Yordle', ['Mind'], 3, 0, 2, { keywords: { Tank: true }, tags: ['Yordle', 'Bandle City'],
    textDe: 'Tank. Wenn du sie spielst: ziehe 1 Karte.', triggers: [{ on: 'play', text: 'Draw 1.', resolve(c) { c.draw(1); } }] });
  spell('falling_comet', 'Falling Comet', ['Mind'], 5, 0, { keywords: { Action: true },
    textDe: 'Action: 6 Schaden an eine Einheit auf einem Battlefield.', targets: [unitAtBf],
    resolve(c) { const u = c.tc('unit')[0]; if (u) c.damage(u, 6); } });
  spell('blast_of_power', 'Blast of Power', ['Order'], 6, 1, { keywords: { Action: true },
    textDe: 'Action: Töte eine Einheit auf einem Battlefield.', targets: [unitAtBf],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.log('kills ' + c.E.cardName(u) + '.'); c.E.kill(c.state, u); } } });
  spell('singularity', 'Singularity', ['Mind'], 6, 2, {
    textDe: '6 Schaden an jede von bis zu zwei Einheiten.', targets: [unitAny(2, 'Choose up to two units.')],
    resolve(c) { for (const u of c.tc('unit')) c.damage(u, 6); } });
  unit('mega_mech', 'Mega-Mech', ['Mind'], 7, 0, 8, { tags: ['Mech', 'Bandle City'], textDe: 'Keine Fähigkeit.' });
  spell('final_spark', 'Final Spark, Lux', ['Mind', 'Order'], 8, 0, { supertypes: ['Signature'], keywords: { Action: true }, tags: ['Lux'],
    textDe: 'Action: 8 Schaden an eine Einheit.', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (u) c.damage(u, 8); } });

  // ================= Master Yi (Calm/Body) =================
  unit('yi_meditative', 'Master Yi, Meditative', ['Calm'], 5, 1, 4, { supertypes: ['Champion'], tags: ['Master Yi', 'Ionia'],
    textDe: 'Solange du 8+ Runen hast: +4 Macht.',
    mightMod(state, src, t) { return (t === src && state.players[src.controller].runes.length >= 8) ? 4 : 0; } });
  unit('yi_honed', 'Master Yi, Honed', ['Body'], 7, 1, 6, { supertypes: ['Champion'], keywords: { Ganking: true }, enterReady: true, tags: ['Master Yi', 'Ionia'],
    textDe: 'Ganking: kann von Battlefield zu Battlefield ziehen. Kommt bereit ins Spiel.' });
  spell('en_garde', 'En Garde', ['Calm'], 1, 0, {
    textDe: 'Eine eigene Einheit erhält +1 Macht, +1 weitere, wenn sie dort allein ist (diesen Zug).', targets: [friendlyUnit],
    resolve(c) {
      const u = c.tc('unit')[0]; if (!u) return;
      const alone = c.E.unitsAtZone(c.state, u.zone).filter(x => x.controller === c.controller).length === 1;
      c.E.addMod(u, { might: alone ? 2 : 1, until: 'endOfTurn' });
    } });
  spell('meditation', 'Meditation', ['Calm'], 2, 0, {
    textDe: 'Zusätzliche Kosten: du darfst eine eigene Einheit erschöpfen. Dann ziehe 2, sonst 1.',
    targets: [{ key: 'exhaust', cost: true, prompt: 'Additional cost: exhaust a ready friendly unit (optional)?', min: 0, max: 1, cand: c => ids(friendly(c).filter(u => !u.exhausted)) }],
    resolve(c) { c.draw(c.t('exhaust').length ? 2 : 1); } });
  spell('mobilize', 'Mobilize', ['Body'], 2, 0, {
    textDe: 'Channele 1 Rune erschöpft. Falls nicht möglich: ziehe 1.',
    resolve(c) { if (c.E.channel(c.state, c.controller, 1, true) < 1) c.draw(1); } });
  unit('stalwart_poro', 'Stalwart Poro', ['Calm'], 2, 0, 2, { keywords: { Shield: 1 }, tags: ['Poro'], textDe: 'Shield: +1 Macht als Verteidiger.' });
  spell('cannon_barrage', 'Cannon Barrage', ['Body'], 2, 1, { keywords: { Reaction: true },
    textDe: 'Reaction: 2 Schaden an alle gegnerischen Einheiten im Kampf.',
    resolve(c) {
      const sd = c.state.showdown; if (!sd || !sd.combat) return;
      for (const u of c.E.unitsAtZone(c.state, sd.bf).filter(x => RB.foe(x.controller, c.controller))) c.damage(u, 2);
    } });
  unit('wielder_of_water', 'Wielder of Water', ['Calm'], 3, 0, 2, { tags: ['Ionia'],
    textDe: 'Greift sie allein an oder verteidigt sie allein: +2 Macht.',
    mightMod(state, src, t) {
      if (t !== src || !(t.attacking || t.defending)) return 0;
      const flag = t.attacking ? 'attacking' : 'defending';
      const b = state.battlefields.find(x => x.id === t.zone); if (!b) return 0;
      return b.units.filter(u => u.controller === t.controller && u[flag]).length === 1 ? 2 : 0;
    } });
  spell('highlander', 'Highlander, Yi', ['Calm', 'Body'], 4, 0, { supertypes: ['Signature'], keywords: { Reaction: true }, tags: ['Master Yi'],
    textDe: 'Reaction: Wähle eine eigene Einheit. Würde sie diesen Zug das nächste Mal sterben: heile sie, erschöpfe sie und rufe sie in die Basis zurück.', targets: [friendlyUnit],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { replaceDeath: true, until: 'endOfTurn' }); c.log('protects ' + c.E.cardName(u) + ' from the next death (Highlander).'); } } });
  unit('playful_phantom', 'Playful Phantom', ['Calm'], 5, 0, 5, { tags: ['Spirit', 'Shadow Isles'], textDe: 'Keine Fähigkeit.' });
  spell('gentlemens_duel', "Gentlemen's Duel", ['Body'], 6, 1, { keywords: { Action: true },
    textDe: 'Action: Eine eigene Einheit erhält +3 Macht. Wähle eine gegnerische Einheit: beide verursachen einander Schaden in Höhe ihrer Macht.',
    targets: [{ key: 'mine', prompt: 'Choose a friendly unit.', min: 1, max: 1, cand: c => ids(friendly(c)) },
      { key: 'theirs', prompt: 'Choose an enemy unit.', min: 1, max: 1, cand: c => ids(enemy(c)) }],
    resolve(c) {
      const a = c.tc('mine')[0], b = c.tc('theirs')[0];
      if (a) c.E.addMod(a, { might: 3, until: 'endOfTurn' });
      if (a && b) {
        const ma = c.E.getMight(c.state, a), mb = c.E.getMight(c.state, b);
        c.E.dealDamage(c.state, b, ma, { controller: c.controller, kind: 'unit' });
        c.E.dealDamage(c.state, a, mb, { controller: c.controller, kind: 'unit' });
        c.log(c.E.cardName(a) + ' and ' + c.E.cardName(b) + ' deal damage to each other.');
      }
    } });
  unit('zephyr_sage', 'Zephyr Sage', ['Calm'], 6, 1, 6, { keywords: { Shield: 1 }, tags: ['Ionia', 'Bird'], textDe: 'Shield: +1 Macht als Verteidiger.' });
  unit('stormclaw_ursine', 'Stormclaw Ursine', ['Body'], 7, 0, 6, { keywords: { Tank: true }, tags: ['Freljord'],
    textDe: 'Tank. Wenn du sie spielst: channele 1 Rune erschöpft.',
    triggers: [{ on: 'play', text: 'Channel 1 Rune exhausted.', resolve(c) { c.E.channel(c.state, c.controller, 1, true); } }] });
  unit('mountain_drake', 'Mountain Drake', ['Body'], 9, 0, 10, { tags: ['Dragon'], textDe: 'Keine Fähigkeit.' });

  // ================= Decks =================
  const D = (name, list) => list.map(([n, q]) => ({ defId: n, qty: q }));
  const decks = {
    annie: { id: 'annie', name: 'Annie - Fury & Chaos', legend: 'legend_annie', champion: 'annie_stubborn', domains: ['Fury', 'Chaos'], runes: { Fury: 6, Chaos: 6 },
      battlefields: ['bf_void_gate', 'bf_targons_peak', 'bf_grove'],
      main: D('annie', [['annie_stubborn', 2], ['gust', 3], ['flash', 2], ['incinerate', 3], ['morbid_return', 3], ['mystic_poro', 3], ['pouty_poro', 2], ['traveling_merchant', 3], ['sneaky_deckhand', 3], ['disintegrate', 3], ['maddened_marauder', 3], ['annie_fiery', 2], ['sai_scout', 3], ['firestorm', 3], ['tibbers', 2]]) },
    garen: { id: 'garen', name: 'Garen - Body & Order', legend: 'legend_garen', champion: 'garen_commander', domains: ['Body', 'Order'], runes: { Body: 6, Order: 6 },
      battlefields: ['bf_trifarian', 'bf_altar', 'bf_grand_plaza'],
      main: D('garen', [['garen_commander', 2], ['confront', 3], ['daring_poro', 3], ['back_to_back', 3], ['crackshot_corsair', 3], ['faithful_manufactor', 3], ['first_mate', 3], ['noxian_drummer', 3], ['vanguard_sergeant', 3], ['dune_drake', 2], ['petty_officer', 2], ['decisive_strike', 2], ['recruit_the_vanguard', 3], ['garen_rugged', 2], ['vanguard_attendant', 3]]) },
    lux: { id: 'lux', name: 'Lux - Order & Mind', legend: 'legend_lux', champion: 'lux_crownguard', domains: ['Order', 'Mind'], runes: { Order: 6, Mind: 6 },
      battlefields: ['bf_candlelit', 'bf_void_gate', 'bf_vilemaw'],
      main: D('lux', [['lux_crownguard', 2], ['stupefy', 3], ['daring_poro', 3], ['ravenbloom_student', 3], ['back_to_back', 3], ['eager_apprentice', 2], ['lecturing_yordle', 3], ['vanguard_sergeant', 3], ['falling_comet', 3], ['blast_of_power', 3], ['lux_illuminated', 2], ['vanguard_attendant', 3], ['singularity', 3], ['mega_mech', 2], ['final_spark', 2]]) },
    masteryi: { id: 'masteryi', name: 'Master Yi - Calm & Body', legend: 'legend_yi', champion: 'yi_meditative', domains: ['Calm', 'Body'], runes: { Calm: 6, Body: 6 },
      battlefields: ['bf_targons_peak', 'bf_obelisk', 'bf_fortified'],
      main: D('masteryi', [['yi_meditative', 2], ['yi_honed', 2], ['en_garde', 3], ['confront', 2], ['meditation', 3], ['mobilize', 3], ['stalwart_poro', 3], ['cannon_barrage', 3], ['wielder_of_water', 3], ['highlander', 2], ['playful_phantom', 3], ['gentlemens_duel', 3], ['zephyr_sage', 3], ['stormclaw_ursine', 3], ['mountain_drake', 2]]) }
  };
  for (const k in decks) C.decks[k] = decks[k];
})(typeof globalThis !== 'undefined' ? globalThis : this);

