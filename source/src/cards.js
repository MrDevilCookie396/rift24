(function (root) { const RB = root.RB = root.RB || {};
  // RB.Cards - Kartenregister (Registry) fuer Riftbound Arena. Mehrdateiig und erweiterbar:
  //   cards.js        dieses Register: register/define/slug, Deck-Pruefung, Deck-Text-Parser, Helfer (Cards.H)
  //   cards.data.js   Rohdaten aller 296 OGN-Karten (generiert, RB.CardData)
  //   cards.core.js   Platzhalter (todo) fuer alle OGN-Karten, Runen, Tokens, 24 Battlefields, 12 OGN-Legenden
  //   cards.ogs.js    die 58 Proving-Grounds-Karten + 4 OGS-Legenden + 4 Starter-Decks (unveraendert aus Phase 1)
  //   cards.<domain>.js / cards.sig.js   Karten je Domaene (Phase B), siehe docs/CARD_AUTHORING.md
  //
  // ===== Hook-API (wird von engine.js aufgerufen; der Zustand enthaelt nur defIds) =====
  // Die vollstaendige, kommentierte Beschreibung steht in docs/CARD_AUTHORING.md.
  // Teams (2v2): seats alternate, so team = seat % 2 (turn order A1, B1, A2, B2). In 1v1 ally(a, b) is exactly a === b.
  RB.ally = (a, b) => a === b || (typeof a === 'number' && typeof b === 'number' && ((a ^ b) & 1) === 0);
  RB.foe = (a, b) => !RB.ally(a, b);
  const DOMAINS = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order'];
  const TYPES = ['unit', 'spell', 'gear', 'legend', 'rune', 'battlefield', 'token'];
  const defs = {}, decks = {}, byCode = {}, bySlug = {};
  // Welche statischen Hooks existieren (die Engine fragt nur dann alle Quellen ab): wird in register() gesetzt
  const flags = { grants: false, givesHere: false, costAura: false, replaceDeath: false, enterReadyAura: false, openAura: false, playRestrict: false, blocksReveal: false, cantReady: false, recallAllOnTie: false, zoneTriggers: false, handGrants: false, extraCostAura: false, cantScore: false, playBlock: false, equipTriggers: false, grantsActivated: false, manaBonus: false, enemyCostAura: false, targetCostAura: false, playGrants: false, cantBeChosen: false, replaceReveal: false, copyText: false, modTriggers: false, damageKills: false, suppressCombatDamage: false, suppressTemporary: false, extraConquer: false, extraHold: false, playDestAura: false, moveCostAura: false, grantsRepeat: false, replaceToken: false, replaceTrash: false, cantBeCountered: false, ignoreDeflect: false, ignoreTank: false, channelCount: false, skipDraw: false, allCostAura: false, allTargetCostAura: false, abilityCostAura: false, replaceScore: false, replaceEffect: false, mightPenaltyBonus: false, trashPlay: false, playBlockCard: false, extraPlayAura: false, channelExtra: false, enterReadyAuraAll: false, noAwakenReady: false, grantsExtraCost: false, costAuraOnce: false, handGrantsTiming: false, grantTags: false };

  // Name -> stabiler Bezeichner (ASCII, Kleinbuchstaben, Unterstrich)
  function slug(name) {
    return String(name).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  }
  // Setzt Standardwerte und traegt die Definition ins Register ein.
  //  - mit d.code: ersetzt einen vorhandenen Platzhalter (todo) desselben Codes; eine zweite echte Implementierung wirft einen Fehler
  //  - ohne d.id: id = slug(name)
  // Englische Kartentexte fuer Karten ohne Text in cards.data.* (OGS-Karten, Legenden, Token): werden in register() eingesetzt, wenn d.text leer ist (QA D-001)
  const TEXT_FALLBACK = {
    "annie_fiery": "Your spells and abilities deal 1 Bonus Damage. (Each instance of damage the spell deals is increased by 1.)",
    "annie_stubborn": "When you play me, return a spell from your trash to your hand.",
    "back_to_back": "[Reaction] (Play any time, even before spells and abilities resolve.) Give two friendly units each +2 [S] this turn.",
    "blast_of_power": "[Action] (Play on your turn or in showdowns.)\nKill a unit at a battlefield.",
    "bomb": "Bomb token. [Deploy] When I die, deal 2 to an enemy unit here and kill your other Bombs here.",
    "cannon_barrage": "[Reaction] (Play any time, even before spells and abilities resolve.) Deal 2 to all enemy units in combat.",
    "confront": "[Action] (Play on your turn or in showdowns.) Units you play this turn enter ready. Draw 1.",
    "crackshot_corsair": "When I attack, deal 1 to an enemy unit here.",
    "daring_poro": "[Assault] (+1 [S] while I'm an attacker.)",
    "decisive_strike": "[Action] (Play on your turn or in showdowns.)\nGive friendly units +2 [S] this turn.",
    "disintegrate": "[Action] (Play on your turn or in showdowns.) Deal 3 to a unit at a battlefield. If this kills it, draw 1.",
    "dune_drake": "When I attack, give me +2 [M] this turn if there is a ready enemy unit here.",
    "eager_apprentice": "While I'm at a battlefield, the Energy costs for spells you play is reduced by [1], to a minimum of [1].",
    "en_garde": "Give a friendly unit +1 [S] this turn, then an additional +1 [S] this turn if it is the only unit you control there.",
    "faithful_manufactor": "When you play me, play a 1 [S] Recruit unit token here.",
    "falling_comet": "[Action] (Play on your turn or in showdowns.) Deal 6 to a unit at a battlefield.",
    "final_spark": "[Action] (Play on your turn or in showdowns.)\nDeal 8 to a unit.",
    "firestorm": "Deal 3 to all enemy units at a battlefield.",
    "first_mate": "When you play me, ready another unit.",
    "flash": "[Reaction] (Play any time, even before spells and abilities resolve.)\nMove up to 2 friendly units to base.",
    "garen_commander": "Other friendly units have +1 [S] here.",
    "garen_rugged": "[Assault 2], [Shield 2] (+2 [S] while I'm an attacker or defender.)",
    "gentlemens_duel": "[Action] (Play on your turn or in showdowns.)\nGive a friendly unit +3 [S] this turn. Then choose an enemy unit. They deal damage equal to their Mights to each other.",
    "gust": "[Reaction] (Play any time, even before spells and abilities resolve.) Return a unit at a battlefield with 3 [S] or less to its owner's hand.",
    "highlander": "[Reaction] (Play any time, even before spells and abilities resolve.)\nChoose a friendly unit. The next time it dies this turn, recall it exhausted instead. (Send it to base. This isn't a move.)",
    "incinerate": "[Action] (Play on your turn or in showdowns.)\nDeal 2 to a unit at a battlefield.",
    "lecturing_yordle": "[Tank] (I must be assigned combat damage first.) When you play me, draw 1.",
    "legend_annie": "At the end of your turn, ready up to 2 runes.",
    "legend_garen": "When you conquer with 4 or more friendly units there, draw 2.",
    "legend_lux": "When you play a spell that costs [5] or more, draw 1.",
    "legend_yi": "While a friendly unit defends alone, it has +2 [S].",
    "lux_crownguard": "[T]: [Reaction] — [Add] [2]. Use only to play spells. (Abilities that add resources can't be reacted to.)",
    "lux_illuminated": "When you play a spell that costs [5] or more, give me +3 [S] this turn.",
    "maddened_marauder": "[Tank] (I must be assigned combat damage first.) When you play me, move a unit from a battlefield to its base.",
    "mech": "Mech token (3 [S]).",
    "meditation": "As an additional cost to play this, you may exhaust a friendly unit. If you do, draw 2. Otherwise, draw 1.",
    "mobilize": "Channel 1 rune exhausted. If you can't, draw 1.",
    "morbid_return": "[Action] (Play on your turn or in showdowns.) Return a unit from your trash to your hand.",
    "mystic_poro": "[Vision] (When you play me, look at the top card of your Main Deck. You may recycle it.)",
    "noxian_drummer": "When I move to a battlefield, play a 1 [S] Recruit unit token here. (It is also at the battlefield.)",
    "petty_officer": "[Assault] (+1 [S] while I'm an attacker.)",
    "pouty_poro": "[Deflect] (Opponents must pay [A] to choose me with a spell or ability.)",
    "ravenbloom_student": "When you play a spell, give me +1 [S] this turn.",
    "recruit": "",
    "recruit": "Recruit token (1 [S]).",
    "recruit_the_vanguard": "[Action] (Play on your turn or in showdowns.)\nPlay four 1 [S] Recruit unit tokens. (They can be played to your base or to battlefields you control.)",
    "sai_scout": "[Vision] (When you play me, look at the top card of your Main Deck. You may recycle it.) You may play me to an open battlefield.",
    "sand_soldier": "Sand Soldier token (2 [S]).",
    "shadow_clone": "Shadow Clone token (0 [S]). When I attack, you may banish a unit from your trash. If you do, give me [Assault 4] this turn.",
    "singularity": "Deal 6 to each of up to two units.",
    "sneaky_deckhand": "You may play me to an open battlefield.",
    "stalwart_poro": "[Shield] (+1 [S] while I'm a defender.)",
    "stormclaw_ursine": "[Tank] (I must be assigned combat damage first.) When you play me, channel 1 rune exhausted.",
    "stupefy": "[Reaction] (Play any time, even before spells and abilities resolve.) Give a unit -1 [S] this turn, to a minimum of 1 [S]. Draw 1.",
    "tentacle": "Tentacle token (1 [S]).",
    "tibbers": "When you play me, deal 3 to all units at battlefields.",
    "traveling_merchant": "When I move, discard 1, then draw 1.",
    "vanguard_attendant": "I enter ready.",
    "wielder_of_water": "While I'm attacking or defending alone, I have +2 [S].",
    "yi_honed": "[Ganking] (I can move from battlefield to battlefield.)\nI enter ready.",
    "yi_meditative": "While you have 8+ runes, I have +4 [S].",
    "zephyr_sage": "[Shield] (+1 [S] while I'm a defender.)",
  };
  function register(d) {
    if (!d || typeof d !== 'object') throw new Error('register: definition missing');
    if (!d.name) throw new Error('register: name missing (' + (d.id || d.code) + ')');
    if (TYPES.indexOf(d.type) < 0) throw new Error('register: unknown type "' + d.type + '" at ' + d.name);
    if (!d.id) d.id = slug(d.name);
    if (d.code) {
      const old = byCode[d.code];
      if (old) { if (!old.todo) throw new Error('register: card ' + d.code + ' (' + d.name + ') is already implemented as "' + old.id + '"'); delete defs[old.id]; delete bySlug[slug(old.name)]; delete byCode[d.code]; }
      if (!d.set) d.set = String(d.code).split('-')[0].toUpperCase();
    }
    if (defs[d.id]) throw new Error('register: defId "' + d.id + '" already exists (' + d.name + ')');
    d.supertypes = d.supertypes || []; d.domains = d.domains || []; d.keywords = d.keywords || {}; d.tags = d.tags || [];
    d.energy = d.energy == null ? null : d.energy; d.power = d.power == null ? null : d.power; d.might = d.might == null ? null : d.might;
    d.textDe = d.textDe || ''; d.text = d.text || ''; if (!d.text.trim() && TEXT_FALLBACK[d.id]) d.text = TEXT_FALLBACK[d.id];
    // Vom Equipment verliehene Schluesselwoerter (def.gives: der angelegten Einheit; def.givesHere: allen eigenen Einheiten am Ort der Einheit) im Kartentext sichtbar machen (Rohdaten verlieren die gedruckte Schluesselwort-Zeile)
    if ((d.gives || d.givesHere) && !d._givesText) { d._givesText = true; const ln = [];
      if (d.gives) for (const k of d.gives) if (!new RegExp('\\[' + k.replace(/ \d+$/, '') + '(?: \\d+)?\\]').test(d.text)) ln.push('[' + k + ']');
      if (d.givesHere) ln.push('Your units here have ' + d.givesHere.map(k => '[' + k + ']').join(', ') + '.');
      if (ln.length) d.text = (d.text ? d.text + '\n' : '') + ln.join('\n'); }
    if (d.triggers && d.triggers.some(t => t.zone === 'trash' || t.zone === 'deck')) d.zoneTriggers = true;   // Trigger von Karten im Trash/Deck (Super Mega Death Rocket, Nocturne)
    if (d.flow && !d.altCost) { const fl = d.flow; d.altCost = (state, p, card) => (card.zone === 'trash' ? { energy: fl.energy, power: fl.power, any: fl.any, flow: true } : null); }   // [Flow]: nur aus dem Trash, zu den Flow-Kosten
    if (Array.isArray(d.empower) && !d._empowerBuilt) { d.activated = empowerAbilities(d).concat(d.activated || []); d._empowerBuilt = true; }   // [Empower]-Kosten = aktivierte Faehigkeiten (vor Equip; mehrere Kostenoptionen = mehrere Faehigkeiten)
    if (d.equip && d.type === 'gear' && !d._equipBuilt) { d.activated = [equipAbility(d)].concat(d.activated || []); d._equipBuilt = true; }   // Equip = aktivierte Faehigkeit "Cost: attach to a friendly unit" (immer Index 0)
    if (Array.isArray(d.activated)) for (const ab of d.activated) if (ab && ab.cost && ab.cost.discard && !ab._discBuilt) {   // cost.discard: Kostenwahl "Discard n cards from hand" (wird bezahlt, nicht nur geprueft)
      const n = ab.cost.discard; ab.targets = [{ key: 'dsc_', cost: true, costAction: 'discard', min: n, max: n, prompt: 'Cost: ' + n + ' hand card(s) to discard.', cand: c => c.me.hand.map(x => x.id) }].concat(ab.targets || []); ab._discBuilt = true;
    }
    if (Array.isArray(d.activated) && !d._timingBuilt) { deriveTimings(d); d._timingBuilt = true; }
    if (d.showOff && !d._showBuilt) {   // [Show Off]: optionale Wahl beim Spielen (Karte aus der Hand zeigen oder eigenes Objekt auf dem Brett waehlen); ev.show / ctx.showed() liefern die festgehaltenen Werte
      const so = d.showOff;
      d.targets = [{ key: 'show', cost: true, costAction: 'show', min: 0, max: 1, prompt: 'Show Off: Reveal ' + so.text + ' (card from hand or own object on the board)? No selection = no.', cand: c => c.E.showOffCandidates(c.state, c.controller, c.cardId, so) }].concat(d.targets || []);
      d._showBuilt = true;
    }
    for (const k in flags) if (d[k]) flags[k] = true;
    defs[d.id] = d;
    if (d.code) byCode[d.code] = d;
    if (d.type !== 'token' || !bySlug[slug(d.name)]) bySlug[slug(d.name)] = d;
    return d;
  }
  // Implementiert eine OGN-Karte ueber ihren Code: Name, Typ, Domaenen, Kosten, Macht, Tags, Text und Schluesselwoerter kommen aus
  // RB.CardData; `impl` ergaenzt/ueberschreibt (triggers, targets, resolve, steps, activated, mightMod ...).
  function define(code, impl) {
    const row = dataRow(code); if (!row) throw new Error('define: unknown code ' + code);
    const d = Object.assign(baseFromRow(row), impl || {});
    if (impl && impl.keywords) d.keywords = Object.assign({}, baseFromRow(row).keywords, impl.keywords);
    return register(d);
  }
  // ---- Rohdaten ----
  let rowIndex = null;
  function dataRow(code) {
    if (!rowIndex) { rowIndex = {}; for (const r of (RB.CardData || [])) rowIndex[r[0]] = r; }
    return rowIndex[code] || null;
  }
  // Weitere Sets (cards.data.<set>.js): Rohdaten nachtragen und fuer jede Zeile einen Platzhalter (todo) anlegen.
  function addData(rows) {
    RB.CardData = RB.CardData || []; dataRow('');
    for (const r of rows) { if (rowIndex[r[0]]) continue; RB.CardData.push(r); rowIndex[r[0]] = r; if (!byCode[r[0]] && !defs[slug(r[1])]) stub(r[0]); }
  }
  const TYPE_MAP = { Unit: 'unit', Spell: 'spell', Gear: 'gear', Legend: 'legend', Rune: 'rune', Battlefield: 'battlefield' };
  function typeOf(row) { const t = TYPE_MAP[row[2].split(' ')[0]] || 'unit'; if (row[3].indexOf('Token') >= 0) return t === 'gear' || t === 'battlefield' ? t : 'token'; return t; }   // Gear-Token (Gold) bleiben Gear; die Instanz traegt token:true
  // Schluesselwoerter, die zur Karte selbst gehoeren: [Kw] bzw. [Kw N] am Satz-/Zeilenanfang (nicht "Other units have [Assault]").
  // Auch ohne Klammern, wenn die ganze Zeile nur das Schluesselwort ist (Datenfehler: "Hidden", "Ganking"). [Quick-Draw] wird zu keywords.QuickDraw.
  const SELF_KWS = ['Action', 'Reaction', 'Assault', 'Shield', 'Tank', 'Ganking', 'Deflect', 'Hidden', 'Legion', 'Vision', 'Deathknell', 'Temporary', 'Accelerate', 'QuickDraw', 'Weaponmaster', 'Unique', 'Repeat', 'Equip', 'Hunt', 'Ambush', 'Backline', 'Flow', 'Deploy', 'Disarm'];
  function parseKeywords(text) {
    const t = String(text || '').replace(/\([^)]*\)/g, ' ').replace(/\s*\/\s*/g, '\n');
    const kws = {}; const re = /(?<=^|\n|\.\s|\]\s*|\u2014\s)\[([A-Z][A-Za-z-]+)(?: (\d+))?\]/g; let m;
    while ((m = re.exec(t))) {
      const k = m[1] === 'Quick-Draw' ? 'QuickDraw' : m[1]; if (SELF_KWS.indexOf(k) < 0) continue;
      if ((k === 'Action' || k === 'Reaction') && t.substr(m.index + m[0].length, 3) === '[>]') continue;   // "[Reaction][>] [T]: ..." = Geschwindigkeit einer aktivierten Faehigkeit
      kws[k] = m[2] ? +m[2] : true;
    }
    // Zeile nur aus Schluesselwoertern: "[Assault 2], [Shield 2]" / "[Disarm] and [Ganking]"
    for (const line of t.split('\n')) { if (!/^\s*\[[A-Z][A-Za-z-]+(?: \d+)?\](?:\s*(?:,|and|\.)?\s*\[[A-Z][A-Za-z-]+(?: \d+)?\])+\s*\.?\s*$/.test(line)) continue;
      const re2 = /\[([A-Z][A-Za-z-]+)(?: (\d+))?\]/g; let m2; while ((m2 = re2.exec(line))) { const k = m2[1] === 'Quick-Draw' ? 'QuickDraw' : m2[1]; if (SELF_KWS.indexOf(k) >= 0 && !kws[k]) kws[k] = m2[2] ? +m2[2] : true; } }
    // Rohdaten ohne Klammern: "Equip [C] (...)" / "Repeat [2]" am Zeilenanfang
    for (const line of t.split('\n')) { const b = /^\s*(Equip|Repeat)\s+(?=\[)/.exec(line); if (b && !kws[b[1]]) kws[b[1]] = true; }
    for (const line of t.split('\n')) { const b = /^\s*([A-Z][A-Za-z-]+)(?: (\d+))?\s*$/.exec(line); if (b) { const k = b[1] === 'Quick-Draw' ? 'QuickDraw' : b[1]; if (SELF_KWS.indexOf(k) >= 0 && !kws[k]) kws[k] = b[2] ? +b[2] : true; } }
    return kws;
  }
  // "[Show Off] a card with Energy cost [7] or more." / "[Show Off] a Mech." / "[Show Off] a card with [Hidden]." -> { noun: 'card'|'unit'|'gear'|'spell'|<Tag>, minEnergy, kw, text }; null bei unbekannter Formulierung
  function parseShowOff(text) {
    for (const l of String(text || '').split('\n')) {
      const m = /^\[Show Off\]\s+(.*?)\.?\s*$/.exec(l.replace(/\([^)]*\)/g, ' ').trim()); if (!m) continue;
      const g = /^an? ([A-Za-z]+)(?: with (?:Energy cost \[(\d+)\] or more|\[([A-Za-z-]+)\]))?$/.exec(m[1].trim()); if (!g) return null;
      const noun = ({ card: 'card', unit: 'unit', gear: 'gear', spell: 'spell' })[g[1].toLowerCase()] || g[1];
      return { noun, minEnergy: g[2] ? +g[2] : 0, kw: g[3] || null, text: m[1].trim() };
    }
    return null;
  }
  // Kostenzeile ("[1][C]", "[A]", "[2]", ", Recycle 2 cards from your trash", ", Kill a friendly unit") -> {energy, power (Power der Kartendomaenen), any, recycleTrash, sacUnit}; null bei Unbekanntem
  function parseCostLine(str) {
    const c = { energy: 0, power: 0, any: 0 }; let rest = String(str || '').replace(/^\s*\u2014\s*/, '');
    rest = rest.replace(/\[(\d+)\]/g, (m, n) => { c.energy += +n; return ' '; }).replace(/\[C\]/g, () => { c.power++; return ' '; }).replace(/\[A\]/g, () => { c.any++; return ' '; });
    rest = rest.replace(/,?\s*spend (\d+) xp/i, (m, n) => { c.xp = +n; return ' '; });
    rest = rest.replace(/,?\s*recycle (\d+) cards? from your trash/i, (m, n) => { c.recycleTrash = +n; return ' '; }).replace(/,?\s*kill a friendly unit/i, () => { c.sacUnit = true; return ' '; });
    return rest.replace(/[\s,.]/g, '') === '' ? c : null;
  }
  // "[Equip] [1][C] (...)" -> Equip-Kosten; "[Repeat] [2][C] (...)" -> Repeat-Kosten
  function parseKwCost(text, kw) {
    for (const line of String(text || '').split('\n')) { const m = new RegExp('^\\[?' + kw + '\\]?\\s*(.*)$').exec(line.trim()); if (m) return parseCostLine(m[1].replace(/\([^)]*\)/g, ' ')); }
    return null;
  }
  // Vendetta: "[Empower] [2][C] (...)", "[Empower] — Discard 1", "[Empower] [5]. This ability costs [3] less if you control 4 or fewer runes.", "[Empower] — [1] or [C]", "[Empower] — [T]"
  // -> { options: [ {energy, power, any, exhaust, discard, discardSpell, sacUnit, dyn} ], max } (mehrere Optionen = "pay one of the costs"); null, wenn keine (oder unbekannte) Kosten.
  const NUM_WORDS = { two: 2, three: 3, four: 4 };
  function parseEmpower(text) {
    const lines = String(text || '').split('\n'); let line = null;
    for (const l of lines) if (/^\[Empower\](?!ed)/.test(l.trim())) { line = l.trim(); break; }
    const mx = /can be \[Empowered\] up to (\w+) times/i.exec(text || ''), max = mx ? NUM_WORDS[mx[1].toLowerCase()] || 0 : 0;
    if (!line) return null;
    let rest = line.replace(/^\[Empower\]\s*/, '').replace(/\([^)]*\)/g, ' ').replace(/^\s*—\s*/, '');
    let dyn = null;
    rest = rest.replace(/\.?\s*This ability costs \[(\d+)\] less if you control (\d+) or fewer runes\.?/i, (m, k, n) => { dyn = { lessIfRunesAtMost: +n, by: +k }; return ' '; })
      .replace(/\.?\s*This ability costs \[1\] less for each rune you control\.?/i, () => { dyn = { lessPerRune: 1 }; return ' '; });
    const parts = rest.split(/\s+or\s+/i), options = [];
    for (let part of parts) {
      const o = { exhaust: false }; part = part.replace(/\.\s*$/, '');
      part = part.replace(/,?\s*discard (\d+)\b/i, (m, n) => { o.discard = +n; return ' '; }).replace(/,?\s*discard a spell\b/i, () => { o.discardSpell = true; return ' '; });
      part = part.replace(/,?\s*kill a friendly unit/i, () => { o.sacUnit = true; return ' '; }).replace(/,?\s*\[T\]/g, () => { o.exhaust = true; return ' '; });
      const c = parseCostLine(part); if (!c) return null;
      o.energy = c.energy; o.power = c.power; o.any = c.any; if (dyn) o.dyn = dyn; options.push(o);
    }
    return options.length ? { options, max } : null;
  }
  // "[Empowered][>] I have +1 [S] and [Ganking]." -> { might, kws: ['Ganking', 'Assault 2', ...] } (nur die reine Aufzaehlung; sonstige [Empowered]-Texte schreibt die Karte selbst)
  function parseEmpowered(text) {
    const out = { might: 0, kws: [] };
    for (const l of String(text || '').split('\n')) {
      const m = /^\[Empowered\]\[>\]\s*I have (.*?)\.?\s*(\(|$)/.exec(l.trim()); if (!m) continue;
      // Aufzaehlung "+N [S]", "[Kw]" (auch "I have +3 [S] and can't be dealt damage ..."): die ersten parsbaren Glieder zaehlen, ab dem ersten Freitext-Glied schreibt die Karte selbst
      const items = m[1].split(/,\s*|\s+and\s+/).map(x => x.trim()).filter(Boolean); let mt = 0; const kws = [];
      for (const it of items) {
        let x; if ((x = /^\+(\d+) \[S\]$/.exec(it))) mt += +x[1]; else if ((x = /^\[([A-Z][A-Za-z-]+)(?: (\d+))?\]$/.exec(it))) kws.push(x[1] + (x[2] ? ' ' + x[2] : '')); else break;
      }
      out.might += mt; for (const k of kws) out.kws.push(k);
    }
    return out;
  }
  function baseFromRow(r) {
    const type = typeOf(r), kw = parseKeywords(r[10]);
    // Legion/Deathknell stehen als "[Legion] - effect" im Text; "Temporary" nur, wenn die Karte selbst es traegt
    const d = { id: slug(r[1]), code: r[0], name: r[1], type, supertypes: r[3].slice(), domains: r[4].slice(), energy: r[5], power: r[6], might: r[7], tags: r[8].slice(), rarity: r[9], text: r[10],
      imageUrl: r[11], confidence: r[12], keywords: kw, textDe: '' };
    // Gear: r[7] ist der Might-Bonus (Equipment). Equip-Kosten und Repeat-Kosten stehen im Text.
    if (type === 'gear' && kw.Equip) { const ec = parseKwCost(r[10], 'Equip'); if (ec) d.equip = ec; }
    if (type === 'spell' && kw.Repeat) { const rc = parseKwCost(r[10], 'Repeat'); if (rc) { d.repeat = true; d.extraCost = { energy: rc.energy, power: rc.power, any: rc.any }; } }
    if (/\[Temporary\]\s*\(If this is unattached/i.test(r[10])) d.temporaryUnattached = true;
    if (type === 'spell' && kw.Flow) { const fc = parseKwCost(r[10], 'Flow'); if (fc) d.flow = { energy: fc.energy, power: fc.power, any: fc.any }; }   // [Flow] [4][C]: aus dem Trash spielbar, danach verbannt (Alternativkosten, siehe register)
    const em = parseEmpower(r[10]); if (em) { d.empower = em.options; if (em.max) d.empowerMax = em.max; }
    const so = parseShowOff(r[10]); if (so) d.showOff = so;
    const eh = parseEmpowered(r[10]); if (eh.might) d.empoweredMight = eh.might; if (eh.kws.length) d.empoweredKws = eh.kws;
    return d;
  }

  // Timing aktivierter Faehigkeiten (Core Rules: Faehigkeiten ohne Schluesselwort nur im eigenen Zug bei offenem Spielfeld; [Action]: eigener Zug oder Showdown; [Reaction]: auch auf der Kette).
  // ab.timing: 'reaction' | 'action' | 'main'. Ausdruecklich gesetztes timing bleibt. Sonst aus den Faehigkeitszeilen des Kartentextes (Klammern/Anfuehrungszeichen entfernt, Zeile mit ':' oder '[>]'),
  // ausgerichtet nach Reihenfolge an den Faehigkeiten ohne Equip/Empower; passt die Anzahl nicht, gilt das gemeinsame Schluesselwort aller Zeilen (sonst 'main').
  function deriveTimings(d) {
    const strip = l => l.replace(/\([^)]*\)/g, '').replace(/"[^"]*"/g, '');
    const lines = String(d.text || '').split('\n').map(strip).filter(l => /:|\[>\]/.test(l) && !/^\s*\[(Equip|Repeat|Empower)\]/.test(l));
    const kws = lines.map(l => /\[Reaction\]/.test(l) ? 'reaction' : /\[Action\]/.test(l) ? 'action' : 'main');
    const plain = d.activated.filter(ab => ab && !ab.equip && !ab.empower && !ab.timing);
    const all = d.activated.filter(ab => ab && !ab.equip && !ab.empower);
    const aligned = lines.length === all.length;
    const common = kws.length && kws.every(k => k === kws[0]) ? kws[0] : 'main';
    for (const ab of d.activated) {
      if (!ab) continue;
      if (ab.equip) { if (!ab.timing) ab.timing = /\[(Action|Reaction)\][^\n]*\[Equip\]|\[Equip\][^\n(]*\[(Action|Reaction)\]/.test(String(d.text || '').replace(/\([^)]*\)/g, '')) ? (/\[Reaction\]/.test(d.text) ? 'reaction' : 'action') : 'main'; continue; }   // Equip: normale Aktivierung (Regel 145.2: eigene Main Phase, offener Zustand, kein Showdown) - ausser der Kartentext sagt [Action]/[Reaction]
      if (ab.empower) { if (!ab.timing) ab.timing = 'action'; continue; }   // Empower: wie bisher Action-Geschwindigkeit
      if (ab.timing) continue;
      ab.timing = aligned ? kws[all.indexOf(ab)] : common;
    }
  }
  // Equip-Faehigkeit (aktiviert, Aktionsgeschwindigkeit): Kosten zahlen, eigene Einheit waehlen (Ziel), beim Aufloesen anlegen. Nicht benutzbar, wenn schon angelegt.
  // d.equip = {energy, power ([C]: Power der Kartendomaenen), any, recycleTrash, sacUnit}. Wird in register() als activated[0] eingetragen.
  function equipAbility(d) {
    const eq = d.equip, cost = { energy: eq.energy || 0, power: eq.power || 0, any: eq.any || 0, domains: eq.power ? d.domains.slice() : [] };
    if (eq.recycleTrash) cost.recycleTrash = eq.recycleTrash; if (eq.xp) cost.xp = eq.xp;
    const own = c => c.E.unitsOnBoard(c.state).filter(u => u.controller === c.controller).map(u => u.id);
    const targets = [{ key: 'unit', prompt: 'Equip: choose a friendly unit to attach to.', min: 1, max: 1, cand: own }];
    if (eq.sacUnit) targets.push({ key: 'sac', cost: true, costAction: 'kill', prompt: 'Equip cost: kill a friendly unit.', min: 1, max: 1, cand: c => own(c).filter(id => id !== (c.choices.unit || [])[0]) });
    return { text: 'Equip', equip: true, cost, targets, costMod: d.equipCostMod, condition: c => !!c.card && !c.card.attachedTo,
      resolve(c) { const u = c.tc('unit')[0], g = c.card; if (u && g && c.E.isUnit(u) && u.controller === c.controller) c.E.attach(c.state, g, u, c.controller); } };
  }

  // [Empower]-Faehigkeit: Kosten zahlen, "I become Empowered". Normal nur benutzbar, wenn nicht Empowered; Objekte mit der Erlaubnis "Empowered several times" (empowerMax > 1, Kayle) ignorieren diese Einschraenkung auch am Maximum: bezahlt, tut dann nichts (Radiance Patch Notes). Kosten wie Equip: Energie/Power/[A] ueber ab.cost, Abwurf/Opfer ueber Kosten-Auswahl (cost-Specs), [T] = exhaust,
  // dynamische Ermaessigung (Runen) ueber ab.costDyn(state, host) -> {energy: delta}. Legenden, Gear und Einheiten haben sie gleich.
  function empowerAbilities(d) {
    return d.empower.map(o => {
      const cost = { energy: o.energy || 0, power: o.power || 0, any: o.any || 0, domains: o.power ? d.domains.slice() : [] }; if (o.exhaust) cost.exhaust = true;
      const targets = [];
      if (o.discard || o.discardSpell) targets.push({ key: 'empDisc', cost: true, costAction: 'discard', prompt: o.discardSpell ? 'Empower cost: discard a spell.' : 'Empower cost: Discard ' + o.discard + ' card(s).', min: o.discard || 1, max: o.discard || 1,
        cand: c => c.me.hand.filter(x => !o.discardSpell || defs[x.defId].type === 'spell').map(x => x.id) });
      if (o.sacUnit) targets.push({ key: 'empSac', cost: true, costAction: 'kill', prompt: 'Empower cost: kill a friendly unit.', min: 1, max: 1, cand: c => c.E.unitsOnBoard(c.state).filter(u => RB.ally(u.controller, c.controller) && u.id !== c.card.id).map(u => u.id) });
      const ab = { text: 'Empower', empower: true, cost, targets,
        condition: c => !!c.card && (c.E.canEmpower(c.card) || (d.empowerMax > 1 && (c.card.zone === 'legend' || c.card.zone === 'base' || /^bf/.test(c.card.zone)))) && targets.every(sp => sp.cand(c).length >= sp.min) };
      if (o.dyn) ab.costDyn = (state, host) => { const n = host.controller === undefined ? 0 : state.players[host.controller].runes.length; return { energy: -(o.dyn.lessPerRune ? n * o.dyn.lessPerRune : (n <= o.dyn.lessIfRunesAtMost ? o.dyn.by : 0)) }; };
      ab.resolve = c => { if (c.card) c.E.empower(c.state, c.card, c.controller); };
      return ab;
    });
  }

  // ================= Helfer fuer Kartenautoren (Cards.H) =================
  const addDef = d => register(d);
  const unit = (id, name, domains, energy, power, might, o) => addDef(Object.assign({ id, name, type: 'unit', domains, energy, power, might }, o));
  const spell = (id, name, domains, energy, power, o) => addDef(Object.assign({ id, name, type: 'spell', domains, energy, power, might: null }, o));
  const gear = (id, name, domains, energy, power, o) => addDef(Object.assign({ id, name, type: 'gear', domains, energy, power, might: null }, o));
  // friendly = own or teammate's (CR 740.1.a); mine = "you control" / "your" (2v2: never the teammate's). Identical in 1v1.
  const friendly = c => c.E.unitsOnBoard(c.state).filter(u => RB.ally(u.controller, c.controller));
  const mine = c => c.E.unitsOnBoard(c.state).filter(u => u.controller === c.controller);
  const enemy = c => c.E.unitsOnBoard(c.state).filter(u => RB.foe(u.controller, c.controller));
  const atBf = list => list.filter(u => u.zone !== 'base');
  const ids = list => list.map(u => u.id);
  const unitAtBf = { key: 'unit', prompt: 'Choose a unit at a battlefield.', min: 1, max: 1, cand: c => ids(atBf(c.E.unitsOnBoard(c.state))) };
  const unitAny = (max, prompt) => ({ key: 'unit', prompt: prompt || 'Choose a unit.', min: 1, max: max || 1, cand: c => ids(c.E.unitsOnBoard(c.state)) });
  const friendlyUnit = { key: 'unit', prompt: 'Choose a friendly unit.', min: 1, max: 1, cand: c => ids(friendly(c)) };
  const myUnit = { key: 'unit', prompt: 'Choose a friendly unit.', min: 1, max: 1, cand: c => ids(mine(c)) };
  // "Each player ..." (2v2: all four players, starting with the controller in turn order). 1v1: the extra steps do nothing.
  const eachSeat = (fn, from) => [0, 1, 2, 3].map(k => c => { const n = c.state.players.length, o = k + (from || 0); if (k < n) return fn(c, (c.controller + o) % n, o % n); });
  // Neu fuer SFD: eigene Equipment (angelegt oder nicht), eigene Einheit mit Equipment, "Equipment with the same controller"
  const myEquipment = c => c.E.gearOnBoard(c.state).filter(g => g.controller === c.controller && c.E.isEquipment(g));
  const equippedUnits = c => c.E.unitsOnBoard(c.state).filter(u => c.E.equipmentOf(c.state, u).length > 0);
  const friendlyEquipment = { key: 'gear', prompt: 'Choose a friendly Equipment.', min: 1, max: 1, cand: c => ids(myEquipment(c)) };
  // Unleashed: [Level N] ist aktiv, solange der Kontrolleur der Quelle >= N XP hat (statische Hooks: H.hasLevel(state, src, 6))
  const hasLevel = (state, src, n) => RB.Engine._.E.hasLevel(state, src.controller, n);
  // [Predict N]: Schritte zum Einfuegen in `steps` (c.mem-Schluessel mit Praefix key): oberste N Karten ansehen, beliebig viele recyceln, den Rest in beliebiger Reihenfolge zurueck.
  // Nutzung: steps: [ ..., ...H.predictSteps(2, 'p1') ]. Bei 3+ Restkarten wird nur die oberste Karte gewaehlt, der Rest behaelt seine Reihenfolge.
  const predictSteps = (n, key) => {
    key = key || 'pr'; const cardsOf = (c, idl) => idl.map(id => { const x = c.E.getCard(c.state, id); return x && { id: x.id, defId: x.defId }; }).filter(Boolean);
    return [
      c => { const top = c.E.peekTop(c.state, c.controller, n); c.mem[key + '_all'] = top.map(x => x.id); if (!top.length) return;
        c.askCards({ key: key + '_rec', prompt: 'Predict ' + n + ': Which of the top cards are recycled? (The rest stay on top.)', candidates: top.map(x => x.id), min: 0, max: top.length, cards: cardsOf(c, top.map(x => x.id)) }); },
      c => { const all = c.mem[key + '_all'] || []; if (!all.length) return; const rec = c.mem[key + '_rec'] || [];
        for (const id of rec) { const x = c.E.getCard(c.state, id); if (x && x.zone === 'deck') c.E.recycleCard(c.state, x); }
        if (rec.length) c.log('recycles ' + rec.length + ' card(s) (Predict).');
        const rest = all.filter(id => rec.indexOf(id) < 0 && (c.E.getCard(c.state, id) || {}).zone === 'deck'); c.mem[key + '_rest'] = rest;
        if (rest.length > 1) c.askCards({ key: key + '_top', prompt: 'Predict: which card goes on top?', candidates: rest, min: 1, max: 1, cards: cardsOf(c, rest) }); },
      c => { const rest = c.mem[key + '_rest'] || []; if (rest.length < 2) return; const top = (c.mem[key + '_top'] || [])[0] || rest[0];
        c.E.putOnTop(c.state, c.controller, [top].concat(rest.filter(id => id !== top))); }
    ];
  };
  // Auswahl des Zielorts beim SPIELEN (Regel 191.2: Ziele/Modi/Entscheidungen werden beim Spielen getroffen, nicht bei der Aufloesung). Option-Spec: Wert steht in c.choices._dest[0] ('base' | bf-Id).
  // H.pickDest(unitKey, destsFn(c, unit) -> [zoneId], {prompt, verb}) und H.unitWithDest(spec, destsFn): schraenkt die Einheitenkandidaten auf solche mit mindestens einem Zielort ein.
  const zoneLabel = (v, c) => v === 'base' ? 'Base' : 'Battlefield ' + c.E.bfName(c.state, v);
  const pickDest = (unitKey, destsFn, o) => { o = o || {}; return { key: o.key || '_dest', option: true, dest: true, min: o.min === undefined ? 1 : o.min, max: 1, prompt: o.prompt || 'Where should the unit be moved?', cand: c => { const u = c.tc(unitKey)[0]; return u ? destsFn(c, u) : []; }, label: zoneLabel,
    describe: (c, v, l) => { const u = c.tc(unitKey)[0]; return (o.verb || 'Move') + ' ' + (u ? c.E.cardName(u) : 'unit') + ' to ' + l; } }; };
  const unitWithDest = (spec, destsFn) => Object.assign({}, spec, { cand: c => spec.cand(c).filter(id => { const u = c.E.getCard(c.state, id); return !!u && destsFn(c, u).length > 0; }) });
  // Battlefield-Wahl beim Spielen: H.pickBf({key:'_bf', prompt, cands(c) -> [bfId], min}). Wert: c.choices[key][0].
  const pickBf = o => { o = o || {}; return { key: o.key || '_bf', option: true, indep: true, dest: true, min: o.min === undefined ? 1 : o.min, max: 1, prompt: o.prompt || 'Choose a battlefield.', cand: c => (o.cands ? o.cands(c) : c.state.battlefields.map(b => b.id)), label: (v, c) => 'Battlefield ' + c.E.bfName(c.state, v), describe: (c, v, l) => (o.verb ? o.verb + ' ' : '') + l }; };
  const chosenBf = (c, key) => ((c.choices || {})[key || '_bf'] || [])[0] || null;
  const H = { pickBf, chosenBf, pickDest, unitWithDest, zoneLabel, hasLevel, predictSteps, add: addDef, unit, spell, gear, friendly, mine, myUnit, eachSeat, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit, myEquipment, equippedUnits, friendlyEquipment };

  // ================= Decks: Pruefung und Text-Parser =================
  const MAIN_SIZE = 40, MAX_COPIES = 3, MAX_SIGNATURE = 3, RUNES = 12, BATTLEFIELDS = 3;
  const NOT_IN_MAIN = ['legend', 'rune', 'battlefield', 'token'];
  // Deck: { name?, legend: defId, champion: defId, main: [{defId, qty}], runes: {Domain: n}, battlefields: [defId x3] }
  // Regeln (Origins Constructed, Duel): 1 Legende, 40 Hauptdeck-Karten inkl. gewaehltem Champion (der Champion teilt einen Tag mit der Legende),
  // max. 3 Kopien je Karte, max. 3 Signature-Karten (nur der Champion der Legende), alle Domaenen (auch Runen) innerhalb der Domaenen der Legende,
  // 12 Runen, 3 verschiedene Battlefields. opts.allowTodo: noch nicht implementierte Karten zulassen.
  // Champion-Tag einer Legende: das Tag, das zugleich Vorname (vor dem Komma) von Champion-Einheiten ist ("Yordle, Heart of the Tempest" -> Kennen, nicht Yordle). Fallback: erstes Tag.
  function legendTag(legend) {
    if (!legend || !legend.tags || !legend.tags.length) return undefined;
    const names = {}; for (const k in defs) { const d = defs[k]; if (d.type === 'unit' && d.supertypes.indexOf('Champion') >= 0) names[String(d.name).split(',')[0].trim()] = 1; }   // nicht gecacht: Decks entstehen waehrend des Ladens
    return legend.tags.find(t => names[t]) || legend.tags[0];
  }
  function validateDeck(deck, opts) {
    opts = opts || {}; const errors = [], warnings = []; const E = m => errors.push(m);
    if (!deck || typeof deck !== 'object') return { ok: false, errors: ['No deck.'], warnings, counts: {} };
    const legend = defs[deck.legend];
    if (!legend) E('Legend is missing or unknown: ' + deck.legend); else if (legend.type !== 'legend') E(legend.name + ' is not a Legend.');
    const ldoms = legend ? legend.domains : [], ltag = legendTag(legend);
    const champ = defs[deck.champion];
    if (!champ) E('Chosen Champion is missing or unknown: ' + deck.champion);
    else if (champ.type !== 'unit' || champ.supertypes.indexOf('Champion') < 0) E(champ.name + ' is not a Champion.');
    else if (legend && ltag && champ.tags.indexOf(ltag) < 0) E(champ.name + ' does not match Legend ' + legend.name + ' (same Champion tag required).');
    let total = 0, sig = 0, champCopies = 0; const counts = {};
    const main = Array.isArray(deck.main) ? deck.main : []; if (!Array.isArray(deck.main)) E('Main deck missing.');
    const seen = {}, uniq = {};
    for (const m of main) {
      const d = defs[m && m.defId];
      if (!d) { E('Unknown card in Main Deck: ' + (m && m.defId)); continue; }
      if (!Number.isInteger(m.qty) || m.qty < 1) { E('Invalid count for ' + d.name + '.'); continue; }
      if (seen[d.id]) E(d.name + ' appears multiple times as an entry (please combine).'); seen[d.id] = 1;
      total += m.qty; counts[d.id] = (counts[d.id] || 0) + m.qty;
      if (d.keywords.Unique) { uniq[d.name] = (uniq[d.name] || 0) + m.qty; if (uniq[d.name] > 1) E(d.name + ' is [Unique]: at most 1 card with this name in the deck.'); }
      if (NOT_IN_MAIN.indexOf(d.type) >= 0) E(d.name + ' (' + d.type + ') does not belong in the Main Deck.');
      if (m.qty > MAX_COPIES && !d.anyCopies) E(d.name + ': at most ' + MAX_COPIES + ' copies (' + m.qty + ').');
      if (d.todo && !opts.allowTodo) E(d.name + (d.code ? ' (' + d.code + ')' : '') + ' is not implemented yet.');
      if (d.supertypes.indexOf('Signature') >= 0) { sig += m.qty; if (ltag && d.tags.indexOf(ltag) < 0) E(d.name + ' is a signature card of another Champion.'); }
      if (legend) for (const dom of d.domains) if (ldoms.indexOf(dom) < 0) { E(d.name + ' is ' + d.domains.join('/') + ', deck identity is ' + ldoms.join('/') + ' (' + legend.name + ').'); break; }
      if (champ && d.id === champ.id) champCopies += m.qty;
    }
    if (Array.isArray(deck.neekoLegends) && deck.neekoLegends.length) {   // Neeko, Blending In: drei verschiedene Legenden (verschiedene Namen, auch von der Startlegende)
      const nm = legend ? [legend.name] : [];
      for (const id of deck.neekoLegends) { const d = defs[id]; if (!d || d.type !== 'legend') E('Neeko Legend unknown or not a Legend: ' + id); else { if (nm.indexOf(d.name) >= 0) E('Neeko: Legends must have different names (' + d.name + ').'); nm.push(d.name); if (d.todo && !opts.allowTodo) E(d.name + ' is not implemented yet.'); } }
      if (deck.neekoLegends.length !== 3) E('Neeko: choose exactly 3 additional Legends (currently ' + deck.neekoLegends.length + ').');
    }
    if (total !== MAIN_SIZE) E('The Main Deck must have exactly ' + MAIN_SIZE + ' cards (currently ' + total + ').');
    if (champ && !champCopies) E('The chosen Champion must be in the main deck.');
    if (sig > MAX_SIGNATURE) E('At most ' + MAX_SIGNATURE + ' signature cards (currently ' + sig + ').');
    let runes = 0; const rn = deck.runes && typeof deck.runes === 'object' ? deck.runes : {}; if (!deck.runes) E('Runes missing.');
    for (const dom in rn) {
      if (DOMAINS.indexOf(dom) < 0) { E('Unknown rune: ' + dom); continue; }
      if (!Number.isInteger(rn[dom]) || rn[dom] < 0) { E('Invalid rune count for ' + dom + '.'); continue; }
      if (rn[dom] > 0 && legend && ldoms.indexOf(dom) < 0) E(dom + ' runes: rune domain is ' + dom + ', deck identity is ' + ldoms.join('/') + ' (' + legend.name + ').');
      runes += rn[dom];
    }
    if (runes !== RUNES) E('Exactly ' + RUNES + ' runes required (currently ' + runes + ').');
    const bfs = Array.isArray(deck.battlefields) ? deck.battlefields : []; if (!Array.isArray(deck.battlefields)) E('Battlefields missing.');
    const bfNames = [];
    for (const b of bfs) { const d = defs[b]; if (!d) E('Unknown Battlefield: ' + b); else if (d.type !== 'battlefield') E(d.name + ' is not a Battlefield.'); else { if (d.todo && !opts.allowTodo) E(d.name + ' is not implemented yet.'); if (d.token || /-t\d+$/.test(d.code || '')) E(d.name + ' is a token Battlefield and cannot be in the deck.'); if (bfNames.indexOf(d.name) >= 0 && bfs.indexOf(b) === bfs.lastIndexOf(b)) E('The battlefields must have different names (' + d.name + ').'); bfNames.push(d.name); } }
    if (bfs.length !== BATTLEFIELDS) E('Exactly ' + BATTLEFIELDS + ' Battlefields required (currently ' + bfs.length + ').');
    if (new Set(bfs).size !== bfs.length) E('The battlefields must be different.');
    return { ok: errors.length === 0, errors, warnings, counts: { main: total, signature: sig, runes, battlefields: bfs.length } };
  }
  // Findet eine Karte nach Name, Slug oder Code ("Gust", "gust", "ogn-169"); Gross-/Kleinschreibung egal
  function find(nameOrCode) {
    const s = String(nameOrCode || '').trim(); if (!s) return null;
    if (defs[s]) return defs[s];
    const lc = s.toLowerCase(); if (byCode[lc]) return byCode[lc];
    const hit = bySlug[slug(s)]; if (hit) return hit;
    const code = /\(\s*(ogn|ogs)-[0-9-]+\s*\)\s*$/i.exec(s); if (code) { const c = byCode[code[0].replace(/[()\s]/g, '').toLowerCase()]; if (c) return c; }
    const sl = slug(s.replace(/\s*\([^)]*\)\s*$/, ''));
    if (bySlug[sl]) return bySlug[sl];
    if (!theless) { theless = {}; for (const k in bySlug) if (/^the_/.test(k) && !bySlug[k.slice(4)]) theless[k.slice(4)] = bySlug[k]; }
    if (theless[sl] || theless[sl.replace(/^the_/, '')]) return theless[sl] || theless[sl.replace(/^the_/, '')];
    // Legenden auch ueber ihren Titel allein ("Heart of the Tempest") oder alte Namen ("Yordle, Heart of the Tempest") finden
    const title = slug(s.replace(/^[^,]*,\s*/, '').replace(/\s*\([^)]*\)\s*$/, ''));
    const hits = []; for (const k in defs) { const d = defs[k]; if (d.type === 'legend' && d.name && slug(d.name.replace(/^[^,]*,\s*/, '')) === title) hits.push(d); }
    if (hits.length === 1) return hits[0];
    // v30.1: aktuelle Namen (nach Korrekturen in cards.final.js) und alte Langnamen ("X, Champion")
    const n0 = slug(s.replace(/\s*\([^)]*\)\s*$/, ''));
    for (const k in defs) { const d = defs[k]; if (d && ((d.name && slug(d.name) === n0) || (d.fullName && slug(d.fullName) === n0))) return d; }
    return null;
  }
  let theless = null;
  // Text-Deck (z.B. aus Piltover Archive / Riftbound-Decklisten):
  //   Abschnittsueberschriften (optional, mit/ohne Doppelpunkt): Legend, Champion, Main Deck/MainDeck, Runes/Rune Deck, Battlefield(s), Sideboard (ignoriert)
  //   Zeilen: "3 Gust", "3x Gust", "Gust x3", "Gust", "6 Fury Rune", "Fury Rune x6", "Fury: 6". Kommentare: # oder //
  // Ohne Ueberschriften wird anhand des Kartentyps zugeordnet (Legende, Battlefields, Runen, Rest = Hauptdeck). Der erste Champion der Legende ist der gewaehlte.
  function suggest(s) {   // naechster Kartenname (Editierdistanz <= 2) fuer Tippfehler im Import
    const q = String(s).toLowerCase().replace(/[^a-z0-9]/g, ''); let best = null, bd = 3;
    const dist = (a, b) => { const m = a.length, n = b.length; let p = []; for (let j = 0; j <= n; j++) p[j] = j; for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[n]; };
    for (const id in defs) { const n = defs[id].name; if (!n) continue; const d = dist(q, n.toLowerCase().replace(/[^a-z0-9]/g, '')); if (d < bd) { bd = d; best = n; } }
    return best;
  }
  function parseDeckText(text) {
    const trimmed = String(text || '').trim();
    if (trimmed[0] === '{') { try { return parseDeckJson(JSON.parse(trimmed)); } catch (e) { return { deck: { name: '', legend: null, champion: null, main: [], runes: {}, battlefields: [] }, errors: ['Invalid JSON: ' + e.message] }; } }
    const errors = [], deck = { name: '', legend: null, champion: null, main: [], runes: {}, battlefields: [] };
    let section = null; const add = (defId, qty) => { const e = deck.main.find(x => x.defId === defId); if (e) e.qty += qty; else deck.main.push({ defId, qty }); };
    let champHint = null, champQty = 0;
    for (let raw of String(text || '').split(/\r?\n/)) {
      let line = raw.replace(/(#|\/\/).*$/, '').trim(); if (!line) continue;
      let inline = null;
      { const ih = /^(legend|champion|chosen champion)\s*:\s*(.+)$/i.exec(line); if (ih && !/^\d+$/.test(ih[2])) { section = ih[1].toLowerCase().startsWith('legend') ? 'legend' : 'champion'; inline = ih[2]; } }
      if (inline !== null) line = inline;
      const head = inline !== null ? null : /^(legend|champion|chosen champion|main ?deck|main|deck|runes?|rune ?deck|rune ?pool|runepool|battlefields?|sideboard|side)\s*:?\s*(\(\d+\))?$/i.exec(line);
      if (head) { const h = head[1].toLowerCase().replace(/\s/g, ''); section = h.startsWith('legend') ? 'legend' : h.includes('champion') ? 'champion' : (h.startsWith('rune') || h.startsWith('runepool')) ? 'runes' : h.startsWith('battlefield') ? 'bf' : h.startsWith('side') ? 'side' : 'main'; continue; }
      const nm = /^name\s*:\s*(.+)$/i.exec(line); if (nm) { deck.name = nm[1].trim(); continue; }
      if (section === 'side') continue;
      let qty = 1, nameStr = line, m;
      if ((m = /^(\d+)\s*[x×]\s*(.+)$/i.exec(line)) && !/^\d+\s+x[a-z]/i.test(line)) { qty = +m[1]; nameStr = m[2]; }   // "3x Gust", "3 x Gust", "3xGust" (aber nicht "3 Xerath")
      else if ((m = /^(\d+)\s+(.+)$/i.exec(line))) { qty = +m[1]; nameStr = m[2]; }
      else if ((m = /^(.+?)\s+x\s*(\d+)$/i.exec(line))) { qty = +m[2]; nameStr = m[1]; }
      else if ((m = /^([A-Za-z]+)\s*:\s*(\d+)$/.exec(line)) && DOMAINS.indexOf(m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()) >= 0) { qty = +m[2]; nameStr = m[1] + ' Rune'; }
      if (section === 'runes') { const rm = /^(?:rune\s*:?\s*)?(fury|calm|mind|body|chaos|order)(?:\s+runes?)?$/i.exec(nameStr.trim()); if (rm) nameStr = rm[1][0].toUpperCase() + rm[1].slice(1).toLowerCase() + ' Rune'; }
      const d = find(nameStr);
      if (!d) { const sg = suggest(nameStr); errors.push('Unknown card: "' + nameStr + '"' + (sg ? ' - did you mean "' + sg + '"?' : '')); continue; }
      if (d.todo) { errors.push('Card not implemented yet: "' + d.name + '" (' + (d.code || d.id) + ')'); continue; }
      if (d.type === 'rune') { deck.runes[d.domains[0]] = (deck.runes[d.domains[0]] || 0) + qty; continue; }
      if (d.type === 'legend') { if (deck.legend && deck.legend !== d.id) errors.push('More than one Legend.'); deck.legend = d.id; continue; }
      if (d.type === 'battlefield') { for (let i = 0; i < qty; i++) deck.battlefields.push(d.id); continue; }
      if (section === 'champion') { champHint = d.id; champQty = (champQty || 0) + qty; continue; }   // wird nach dem Parsen eingerechnet (Export-Formate unterscheiden sich)
      add(d.id, qty);
    }
    if (champHint) { const tot = deck.main.reduce((n, x) => n + x.qty, 0); if (!(tot >= MAIN_SIZE && deck.main.some(x => x.defId === champHint))) add(champHint, champQty); }   // Champion-Abschnitt: nur addieren, wenn das Hauptdeck ihn nicht schon enthaelt
    const lg = deck.legend && defs[deck.legend], tag = legendTag(lg);
    deck.champion = champHint && deck.main.some(x => x.defId === champHint) ? champHint : null;
    if (!deck.champion && tag) { const c = deck.main.map(x => defs[x.defId]).find(d => d.supertypes.indexOf('Champion') >= 0 && d.tags.indexOf(tag) >= 0 && d.type === 'unit'); if (c) deck.champion = c.id; }
    if (!deck.legend) errors.push('No Legend found.');
    return { deck, errors };
  }
  // JSON-Deck (Export anderer Deckbauer): { name, legend, champion, main|deck|cards: [{card|name|id|code, qty|count|quantity}] | {name: qty}, runes: {Fury: 6} | [{name, qty}], battlefields|bfs: [name|{name}] }
  function parseDeckJson(o) {
    const errors = [], deck = { name: String(o.name || o.deckName || ''), legend: null, champion: null, main: [], runes: {}, battlefields: [] };
    const nameOf = x => (x && typeof x === 'object') ? (x.card || x.name || x.id || x.code || x.defId) : x, qtyOf = x => (x && typeof x === 'object') ? +(x.qty || x.count || x.quantity || x.n || 1) : 1;
    const entries = v => Array.isArray(v) ? v.map(x => [nameOf(x), qtyOf(x)]) : (v && typeof v === 'object') ? Object.keys(v).map(k => [k, +v[k] || 1]) : (v ? [[v, 1]] : []);
    const look = n => { const d = find(nameOf(n)); if (!d) errors.push('Unknown card: "' + nameOf(n) + '"'); else if (d.todo) { errors.push('Card not implemented yet: "' + d.name + '"'); return null; } return d; };
    if (o.legend) { const d = look(o.legend); if (d) deck.legend = d.id; }
    for (const [n, q] of entries(o.main || o.deck || o.cards || o.mainDeck)) { const d = look(n); if (!d) continue; if (d.type === 'legend') deck.legend = deck.legend || d.id; else if (d.type === 'battlefield') for (let i = 0; i < q; i++) deck.battlefields.push(d.id); else if (d.type === 'rune') deck.runes[d.domains[0]] = (deck.runes[d.domains[0]] || 0) + q; else { const e = deck.main.find(x => x.defId === d.id); if (e) e.qty += q; else deck.main.push({ defId: d.id, qty: q }); } }
    if (o.runes) for (const [n, q] of entries(o.runes)) { const nm = String(n); const dom = DOMAINS.find(x => x.toLowerCase() === nm.replace(/\s*runes?$/i, '').toLowerCase()); if (dom) deck.runes[dom] = (deck.runes[dom] || 0) + q; else { const d = look(n); if (d && d.type === 'rune') deck.runes[d.domains[0]] = (deck.runes[d.domains[0]] || 0) + q; } }
    for (const [n] of entries(o.battlefields || o.bfs || o.battlefield)) { const d = look(n); if (d) deck.battlefields.push(d.id); }
    if (o.champion) { const d = look(o.champion); if (d) { deck.champion = d.id; if (!deck.main.some(x => x.defId === d.id)) deck.main.push({ defId: d.id, qty: 1 }); } }
    const lg = deck.legend && defs[deck.legend], tag = legendTag(lg);
    if (!deck.champion && tag) { const c = deck.main.map(x => defs[x.defId]).find(d => d.supertypes.indexOf('Champion') >= 0 && d.tags.indexOf(tag) >= 0 && d.type === 'unit'); if (c) deck.champion = c.id; }
    if (!deck.legend) errors.push('No Legend found.');
    return { deck, errors };
  }
  // Statistik/Abfragen fuer UI und Werkzeuge
  const list = f => Object.keys(defs).map(k => defs[k]).filter(f || (() => true));
  const implemented = () => list(d => !d.todo);

  // Platzhalter (todo) fuer eine OGN-Karte: Daten und Schluesselwoerter stimmen, Effekte fehlen noch
  const stub = code => { const r = dataRow(code); return register(Object.assign(baseFromRow(r), { todo: true })); };
  RB.Cards = { defs, decks, DOMAINS, TYPES, flags, register, define, stub, addData, slug, find, byCode, dataRow, parseKeywords, parseCostLine, validateDeck, legendTag, parseDeckText, list, implemented, H,
    FILES: ['cards.js', 'cards.data.js', 'cards.core.js', 'cards.ogs.js', 'cards.body.js', 'cards.calm.js', 'cards.chaos.js', 'cards.fury.js', 'cards.mind.js', 'cards.order.js', 'cards.sig.js', 'cards.zdecks.js'] };

  // Node: alle weiteren Kartendateien (cards.*.js) automatisch laden. Im Browser sind sie vorher per <script> eingebunden (build.js).
  if (typeof require === 'function' && typeof process !== 'undefined' && !RB.Cards._noAutoload) {
    try {
      const fs = require('fs'), path = require('path'); const dir = typeof __dirname === 'string' ? __dirname : '.';
      const first = RB.Cards.FILES.slice(1), others = fs.readdirSync(dir).filter(f => /^cards\..+\.js$/.test(f) && first.indexOf(f) < 0).sort();
      for (const f of first.concat(others)) if (fs.existsSync(path.join(dir, f))) require(path.join(dir, f));
    } catch (e) { if (e && e.code !== 'MODULE_NOT_FOUND') throw e; }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);

