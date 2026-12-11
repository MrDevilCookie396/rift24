(function (root) { const RB = root.RB = root.RB || {};
  // Meta-Decks (Turnierlisten, Stand November 2026): ersetzen die Starter-Decks der jeweiligen Legende unter derselben Deck-id
  // (z. B. 'rad_riven_the_exile', 'ogn_kaisa'), damit Verweise stabil bleiben. Quellen/Daten: docs/DECKS.md.
  // Die Listen sind unveraendert aus den Turnier-Veroeffentlichungen (Karten nach Namen aufgeloest). Turnierlisten nennen den Champion
  // oft separat (Champion Zone) - er wird hier als zusaetzliche Kopie ins 40er-Hauptdeck gelegt.
  // Laedt NACH cards.zdecks.lib.js und VOR den Set-Dateien (cards.zdecks.rad/sfd/unl/ven.js), die Legenden mit Meta-Deck auslassen.
  const C = RB.Cards, defs = C.defs;
  const norm = s => String(s).toLowerCase().replace(/[\u2019`]/g, "'").replace(/\s+/g, ' ').trim();
  // Offizielle Ban-Liste Constructed Standard (22 Karten, Stand 08.12.2026; letzte Welle "Radiance Ban List Updates" gueltig ab 23.11.2026, angekuendigt 13.11.2026,
  // playriftbound.com; vorher: Ekko, Recurrent + Stacked Deck ab 18.09.2026; Gesamtliste: riftbound.gg/rules/banned-cards). Keine Restricted-Liste.
  // 2v2 verbietet zusaetzlich die Legende Master Yi, Wuju Bladesman (hier nicht Teil von BANNED). Die Engine erzwingt nichts: Decks bekommen `banned` (Hinweis), Import warnt.
  const BANNED = ["Aspirant's Climb", "Emperor's Dais", "Obelisk of Power", "Reaver's Row", "Star Spring", "The Arena's Greatest", "The Dreaming Tree",
    "Baited Hook", "Dazzling Aurora", "Scrapheap", "Zhonya's Hourglass", "Called Shot", "Fight or Flight", "Stacked Deck",
    "Brynhir Thundersong", "Draven, Vanquisher", "Ekko, Recurrent", "Nocturne, Horrifying", "Rhasa the Sunderer", "Riven, Broken Blade", "Stealthy Pursuer", "Stellacorn Herder"];
  C.BANNED = BANNED.slice(); C.BANNED_ASOF = '2026-11-23';
  // Namen der verbotenen Karten in einem Deck-Objekt ({legend, champion, main:[{defId,qty}], battlefields:[defIds]}); leeres Array = legal
  C.bannedIn = function (deck) {
    const ids = [deck.legend, deck.champion].concat((deck.main || []).map(m => m.defId), deck.battlefields || []).filter(Boolean), out = [];
    ids.forEach(id => { const d = defs[id]; if (d && BANNED.some(b => norm(b) === norm(d.name)) && out.indexOf(d.name) < 0) out.push(d.name); });
    return out;
  };
  // Kartendaten-Abweichung: Einige RAD-Karten haben in den eingebundenen Kartendaten eine Domaene, mit der die Turnierliste nicht regelkonform waere
  // (Bilgewater Tracker = Body, The Good Stuff = Body, Blossoming Dreamroot = Chaos). Nur dann wird ersetzt (Deck-Feld `note`); stimmen die Daten, bleibt die Liste unveraendert.
  const SUBST = { kaisa: { 'Bilgewater Tracker': 'Gem Jammer' }, mordekaiser: { 'Bilgewater Tracker': 'Gem Jammer' }, vex: { 'The Good Stuff': 'Gust' }, orianna: { 'Blossoming Dreamroot': 'Watchful Sentry' } };
  const LIST = [
    { key: "ornn", legend: "Ornn, Fire Below the Mountain", champion: "Ornn, Blacksmith", archetype: "Equipment-Midrange (Calm/Mind) - post-ban Budapest winner",
      source: "Riftbound Showdown Budapest, 1st PoW Kapi (545 players)", date: "2026-11-28",
      runes: {"Calm":9,"Mind":3}, battlefields: ["Ornn's Forge","Seat of Power","Veiled Temple"],
      main: [[2, "Aspiring Engineer"], [3, "Brutalizer"], [2, "Charm"], [3, "Clockwork Keeper"], [1, "Cloth Armor"], [3, "Defy"], [2, "Guardian Angel"], [1, "Mask of Foresight"], [3, "Patched Porobot"], [3, "Pit Crew"], [3, "Poro Snax"], [3, "Scuttle Crab"], [3, "Seal of Focus"], [3, "Sprite Fountain"], [3, "Sterak's Gage"], [1, "Twilight Shroud"]] },
    { key: "irelia", legend: "Irelia, Blade Dancer", champion: "Irelia, Fervent", archetype: "Tempo-Gear (Calm/Chaos) - S tier (60% match win rate), 3 of the Budapest top 8",
      source: "Riftbound Showdown Budapest, 2nd HXN Tats", date: "2026-11-28",
      runes: {"Calm":6,"Chaos":6}, battlefields: ["Abandoned Hall","Sunken Temple","Targon's Peak"],
      main: [[1, "Battle Preparations"], [3, "Boots of Swiftness"], [2, "Charm"], [3, "Defiant Dance"], [3, "Defy"], [3, "Discipline"], [2, "Edge of Night"], [1, "Evelynn, Entrancing"], [3, "Find Your Center"], [1, "Flash"], [3, "Guardian Angel"], [2, "Hunker Down"], [1, "Orianna, Exquisite"], [1, "Ride the Wind"], [3, "Scuttle Crab"], [2, "The Good Stuff"], [2, "Tideturner"], [1, "Twilight Shroud"], [2, "Vex, Apathetic"]] },
    { key: "masteryi", legend: "Master Yi, Wuju Bladesman", champion: "Master Yi, Tempered", archetype: "Aggro (Body/Calm) - watch-list (61.8% win rate), Budapest top 8",
      source: "Riftbound Showdown Budapest, 3rd Viktor", date: "2026-11-28",
      runes: {"Body":7,"Calm":5}, battlefields: ["Grove of the God-Willow","Power Nexus","Seat of Power"],
      main: [[1, "Alpha Strike"], [3, "Charm"], [3, "Defy"], [3, "Discipline"], [3, "Elnuk Herd"], [2, "En Garde"], [3, "First Mate"], [3, "Lonely Poro"], [1, "Not So Fast"], [1, "Onslaught"], [3, "Pit Rookie"], [3, "Punch First"], [1, "Rampage"], [3, "Rengar, Trophy Hunter"], [2, "Ruin Runner"], [3, "Scuttle Crab"], [1, "Sterak's Gage"]] },
    { key: "lillia", legend: "Lillia, Bashful Bloom", champion: "Lillia, Fae Fawn", archetype: "Control (Calm/Mind) - S tier (57.8%), 3 of the Convergence V top 16",
      source: "Convergence V, 2nd Peninha", date: "2026-12-06",
      runes: {"Calm":7,"Mind":5}, battlefields: ["Abandoned Hall","Ravenbloom Conservatory","Seat of Power"],
      main: [[3, "Ravenbloom Student"], [2, "Scuttle Crab"], [3, "Irelia, Fervent"], [2, "Charm"], [2, "Defy"], [3, "Hunker Down"], [3, "Life from Stone"], [3, "Stupefy"], [1, "Twilight Shroud"], [2, "Battle Preparations"], [3, "Discipline"], [1, "Lilting Lullaby"], [3, "Smoke and Mirrors"], [2, "Consult the Past"], [3, "Frigid Jewel"], [2, "Sprite Fountain"], [1, "Heart of Dark Ice"]] },
    { key: "nasus", legend: "Nasus, Curator of the Sands", champion: "Nasus, Ascended", archetype: "Control (Calm/Mind) - A tier (54%), 3 of the Convergence V top 16",
      source: "Convergence V, 3rd AlyGu_25", date: "2026-12-06",
      runes: {"Calm":6,"Mind":6}, battlefields: ["Rockfall Path","Sigil of the Storm","Targon's Peak"],
      main: [[2, "Lonely Poro"], [3, "Ravenbloom Student"], [3, "Scuttle Crab"], [1, "Tasty Faefolk"], [3, "Thousand-Tailed Watcher"], [3, "The Empyrean"], [2, "Bellows Breath"], [1, "Charm"], [3, "Defy"], [1, "En Garde"], [1, "Life from Stone"], [3, "Stupefy"], [1, "Twilight Shroud"], [3, "Discipline"], [2, "Temporal Breach"], [2, "Back Off"], [3, "Find Your Center"], [1, "Consult the Past"], [1, "Time Warp"]] },
    { key: "kaisa", legend: "Kai'Sa, Daughter of the Void", champion: "Kai'Sa, Survivor", archetype: "Control (Fury/Mind) - S tier (59%), second most played legend",
      source: "Convergence V, 4th NBC Prohell", date: "2026-12-06",
      runes: {"Fury":7,"Mind":5}, battlefields: ["Frozen Fortress","The Candlelit Sanctum","Void Gate"],
      main: [[3, "Plundering Poro"], [3, "Bilgewater Tracker"], [2, "Lecturing Yordle"], [3, "Noxus Hopeful"], [2, "Ferrous Forerunner"], [3, "Thousand-Tailed Watcher"], [3, "The Empyrean"], [2, "Bellows Breath"], [3, "Hextech Ray"], [3, "Stupefy"], [1, "Brittle Steel"], [3, "Falling Star"], [2, "Smoke Screen"], [1, "Temporal Breach"], [1, "Perfect Execution"], [2, "Sky Splitter"], [2, "Time Warp"]] },
    { key: "kennen", legend: "Yordle, Heart of the Tempest", champion: "Kennen, Storm of Shuriken", archetype: "Midrange (Chaos/Order) - S tier (57.8%), Qingdao Regional Open winner",
      source: "Qingdao Regional Open, 1st", date: "2026-12-05",
      runes: {"Chaos":9,"Order":3}, battlefields: ["Minefield","Trifarian War Camp","Zaun Warrens"],
      main: [[3, "Bedeviling Stranger"], [3, "Traveling Merchant"], [3, "Trifarian Captain"], [3, "Tornado Warrior"], [3, "Tail-Cloaked Matriarch"], [2, "Fizz, Trickster"], [2, "Vex, Apathetic"], [1, "Cemetery Attendant"], [3, "Lightning Rush"], [2, "Gust"], [2, "Ride the Wind"], [2, "Switcheroo"], [2, "Star-Crossed"], [1, "An Offer You Can't Refuse"], [3, "Seal of Discord"], [2, "Boots of Swiftness"], [2, "Edge of Night"]] },
    { key: "vex", legend: "Vex, Gloomist", champion: "Vex, Apathetic", archetype: "Tempo (Calm/Chaos) - S tier (57.7%), most-played Showdown legend after Evelynn",
      source: "Convergence V, 12th McBiggs (5-1-1)", date: "2026-12-06",
      runes: {"Calm":6,"Chaos":6}, battlefields: ["Bandle Scouts' Academy","Hunters' Circle","Startipped Peak"],
      main: [[3, "Bedeviling Stranger"], [2, "Mutated Mouser"], [3, "Tideturner"], [3, "Pyke, Returned"], [3, "Astral Heron"], [1, "Baron Nashor"], [1, "Charm"], [3, "Defy"], [2, "Gust"], [2, "Battle Preparations"], [3, "Discipline"], [1, "Not So Fast"], [1, "Rebuke"], [2, "Switcheroo"], [2, "Star-Crossed"], [1, "Boots of Swiftness"], [3, "Edge of Night"], [1, "The Good Stuff"], [2, "Hunting Blind"]] },
    { key: "fiora", legend: "Fiora, Grand Duelist", champion: "Fiora, Victorious", archetype: "Aggro-Midrange (Body/Order) - won Convergence V (9-1), three lists in the top 11",
      source: "Convergence V, 1st Jouwwi", date: "2026-12-06",
      runes: {"Body":7,"Order":5}, battlefields: ["Packed Amphitheater","Risen Altar","Sunken Temple"],
      main: [[3, "Pit Rookie"], [3, "Kayle, Justified"], [2, "Kinkou Initiate"], [2, "Poppy, Paragon"], [3, "Rengar, Trophy Hunter"], [3, "Rift Herald"], [3, "Mordekaiser, Dominating"], [2, "Elder Dragon"], [3, "Punch First"], [3, "Sacrifice"], [3, "Riposte"], [2, "Rampage"], [2, "Divining Shells"], [2, "Portable Portal"], [3, "Shepherd's Heirloom"]] },
    { key: "evelynn", legend: "Evelynn, Agony's Embrace", champion: "Evelynn, Entrancing", archetype: "Aggro-Tempo (Body/Chaos) - most played legend post-ban; list is pre-ban, contains no currently banned card",
      source: "Riftbound Regional Championship Stuttgart, Best-of Neizzer", date: "2026-11-08",
      runes: {"Body":4,"Chaos":8}, battlefields: ["Bandle Scouts' Academy","Startipped Peak","Zaun Warrens"],
      main: [[1, "An Offer You Can't Refuse"], [1, "Baron Nashor"], [3, "Bedeviling Stranger"], [2, "Boots of Swiftness"], [3, "Edge of Night"], [2, "Ember Monk"], [2, "Ezreal, Prodigy"], [2, "Fizz, Trickster"], [3, "Gust"], [2, "Gutter Guardian"], [2, "Hold 'Em"], [2, "Rampage"], [2, "Star-Crossed"], [2, "Switcheroo"], [3, "Tail-Cloaked Matriarch"], [2, "Tideturner"], [3, "Tornado Warrior"], [2, "Vex, Apathetic"]] },
    { key: "diana", legend: "Diana, Scorn of the Moon", champion: "Diana, Lunari", archetype: "Control-Tempo (Chaos/Mind) - list is pre-ban, contains no currently banned card",
      source: "Riftbound Regional Championship Stuttgart, Best-of CatL Xemnon", date: "2026-11-08",
      runes: {"Chaos":7,"Mind":5}, battlefields: ["Abandoned Hall","Packed Amphitheater","Targon's Peak"],
      main: [[1, "An Offer You Can't Refuse"], [1, "Eclipse"], [1, "Fizz, Trickster"], [3, "Gust"], [2, "Hard Bargain"], [3, "Hwei, Brooding Painter"], [3, "Moonfall"], [3, "Ravenbloom Student"], [1, "Rebuke"], [3, "Ride the Wind"], [2, "Smoke Screen"], [3, "Sprite Fountain"], [2, "Star-Crossed"], [3, "Stupefy"], [3, "Tideturner"], [2, "Traveling Merchant"], [3, "Vex, Apathetic"]] },
    { key: "rengar", legend: "Rengar, Pridestalker", champion: "Rengar, Trophy Hunter", archetype: "Aggro (Body/Fury) - ADAPTED: banned battlefields Emperor's Dais + Star Spring replaced by Power Nexus + Grove of the God-Willow",
      source: "Riftbound Regional Championship Stuttgart, Best-of KZG Rowan", date: "2026-11-08",
      runes: {"Body":8,"Fury":4}, battlefields: ["Power Nexus","Seat of Power","Grove of the God-Willow"],
      main: [[1, "Elnuk Herd"], [1, "Ferrous Forerunner"], [3, "First Mate"], [3, "Grim Apothecary"], [3, "Inferna"], [3, "Irresistible Faefolk"], [3, "Kai'Sa, Survivor"], [3, "Kinkou Initiate"], [2, "Nidalee, Cat Form"], [3, "Noxus Hopeful"], [1, "Pakaa Cub"], [3, "Pit Rookie"], [3, "Punch First"], [1, "Pyke, Dockside Butcher"], [2, "Rampage"], [2, "Sabotage"], [2, "Thrill of the Hunt"]] }
  ];
  C.META_LEGENDS = C.META_LEGENDS || {};
  const byName = {};
  for (const k in defs) { const d = defs[k]; if (!d.code || d.test || d.todo) continue; (byName[norm(d.name)] = byName[norm(d.name)] || []).push(d); }
  const one = (name, type) => { const h = (byName[norm(name)] || []).filter(d => !type || d.type === type); return h.length === 1 ? h[0] : null; };
  // alte Starter-Deck-id der Legende (Rueckwaertskompatibilitaet): Origins 'ogn_<kurz>', sonst '<set>_<legend-id>'
  // Ausnahme: Kai'Sa-Meta liegt unter 'meta_kaisa'; 'ogn_kaisa' bleibt als Origins-Starter (Standard-Deck der Testhilfe T.game, Battlefields ohne Spezialeffekte).
  const ID_OVERRIDE = { legend_kaisa: 'meta_kaisa' };
  const idFor = l => ID_OVERRIDE[l.id] ? ID_OVERRIDE[l.id] : l.set === 'OGN' ? 'ogn_' + l.id.replace(/^legend_/, '') : String(l.set).toLowerCase() + '_' + l.id;
  C.buildMetaDecks = function () {
    const made = [];
    for (const e of LIST) {
      const lg = one(e.legend, 'legend'), ch = one(e.champion, 'unit');
      if (!lg || !ch) { if (root.console) console.warn('Meta deck ' + e.key + ': Legend/Champion not found'); continue; }
      const main = []; let bad = false;
      const notes = [], put = (d, q) => { const r = main.find(x => x.defId === d.id); if (r) r.qty = Math.min(3, r.qty + q); else main.push({ defId: d.id, qty: q }); };
      for (const m of e.main) {
        let d = one(m[1]); if (!d) { bad = true; if (root.console) console.warn('Meta deck ' + e.key + ': card missing: ' + m[1]); break; }
        const sub = SUBST[e.key] && SUBST[e.key][m[1]];
        if (sub && d.domains.some(x => lg.domains.indexOf(x) < 0)) { const r = one(sub); if (r) { notes.push(m[0] + 'x ' + m[1] + ' -> ' + sub); d = r; } }
        put(d, m[0]);
      }
      if (bad) continue;
      const bfs = e.battlefields.map(n => one(n, 'battlefield')); if (bfs.some(b => !b)) { if (root.console) console.warn('Meta deck ' + e.key + ': Battlefield missing'); continue; }
      const total = main.reduce((n, m) => n + m.qty, 0), row = main.find(m => m.defId === ch.id);
      if (total === 39) { if (row) row.qty++; else main.push({ defId: ch.id, qty: 1 }); }   // Champion aus der Champion Zone als Kopie ins 40er-Deck
            const deck = { id: idFor(lg), name: lg.name.split(',')[0] + ' – ' + lg.domains.join(' & ') + ' (Meta)', legend: lg.id, champion: ch.id, domains: lg.domains.slice(), runes: e.runes, battlefields: bfs.map(b => b.id), main,
        group: 'Meta', archetype: e.archetype, source: e.source, date: e.date, desc: e.archetype + ' | ' + e.source + ', ' + e.date };
      if (notes.length) deck.note = 'replaced (card data domain): ' + notes.join('; ');
      const ban = C.bannedIn(deck); if (ban.length) deck.banned = ban;
      C.decks[deck.id] = deck; C.META_LEGENDS[lg.id] = deck.id; made.push(deck);
    }
    return made;
  };
  C.buildMetaDecks();
})(typeof globalThis !== 'undefined' ? globalThis : this);
