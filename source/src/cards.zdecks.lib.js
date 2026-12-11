(function (root) { const RB = root.RB = root.RB || {};
  // Gemeinsamer Baukasten fuer die Set-Starter-Decks (Origins + SFD/UNL/VEN/RAD). cards.zdecks.<set>.js rufen RB.Cards.makeStarterDecks(opts) auf.
  // Nur fuer Legenden OHNE Meta-Liste (RB.Cards.META_LEGENDS, siehe cards.zdecks.meta.js): dort gilt die Turnierliste.
  // Regeln: Cards.validateDeck (40 Karten, max. 3 Kopien, Domaenen der Legende, Champion-Tag, max. 3 Signature, 12 Runen, 3 verschiedene Battlefields).
  // Kein Zufall: Das Deck wird um ein Thema der Legende/des Champions gebaut (Kartentexte + Tags: Mech, Equipment, Spells, Drachen, Poros, Schluesselwoerter wie
  // Deathknell/Mighty/Buff ...). Karten mit passendem Tag/Schluesselwort/Textbezug bekommen Bonus, dazu Kostenkurve und Typ-Quoten; Runen folgen der Kartenverteilung.
  const C = RB.Cards, defs = C.defs;
  const REGIONS = ['Ionia', 'Noxus', 'Bilgewater', 'Demacia', 'Shurima', 'Bandle City', 'Shadow Isles', 'Piltover', 'Mount Targon', 'Freljord', 'Zaun', 'The Void', 'Ixtal', 'Trifarian'];
  const CURVE = [[0, 2, 12], [3, 4, 14], [5, 6, 6], [7, 99, 1]];   // Zielanzahl Nicht-Champion-Karten je Energiebereich (Rest nach Wert)
  const isTok = d => d.token || /-t\d+$/.test(d.code || '');
  const BAD_BF = ["Aspirant's Climb"];   // schwache/situative Battlefields nicht automatisch waehlen
  const OGN_BFS = ['bf_grove', 'bf_altar', 'bf_monastery', 'bf_navori', 'bf_targons_peak', 'bf_startipped', 'bf_trifarian', 'bf_zaun_warrens', 'bf_reckoners_arena', 'bf_back_alley_bar', 'bf_sigil', 'bf_candlelit'];
  const kwOf = t => { const m = String(t || '').match(/\[[A-Za-z][A-Za-z\- ']+\]/g) || []; return m.map(x => x.slice(1, -1)).filter(x => x.length > 2); };
  const lc = s => String(s || '').toLowerCase();
  // Thema einer Legende: Typ-Tags (Mech, Equipment ...), Schluesselwoerter und Stichworte aus den Kartentexten von Legende, Champions und Signature-Karten
  function themeOf(lg, tag, champs, sigs, nameTags) {
    const src = [lg].concat(champs, sigs), words = {}, kws = {}, types = {};
    const typeTag = t => t !== tag && !nameTags[t] && REGIONS.indexOf(t) < 0;
    src.forEach((d, i) => { const w = i === 0 ? 2 : 1;
      (d.tags || []).forEach(t => { if (typeTag(t)) types[t] = (types[t] || 0) + w; });
      kwOf(d.text).forEach(k => { if (!/^[SACETMBR]$/.test(k) && ['Reaction', 'Action', 'Add', 'Equip'].indexOf(k) < 0) kws[k] = (kws[k] || 0) + w; });
      Object.keys(d.keywords || {}).forEach(k => { if (['Reaction', 'Action', 'Unique'].indexOf(k) < 0) kws[k] = (kws[k] || 0) + w; });
      const t = lc(d.text);
      Object.keys(types).forEach(k => { if (t.indexOf(lc(k)) >= 0) types[k] += w; });
      ['equipment', 'spell', 'token', 'gear', 'recycle', 'trash', 'draw', 'ready', 'exhaust', 'stun', 'recruit', 'sprite', 'mech', 'dragon', 'poro', 'discard', 'attach', 'buff', 'mighty', 'legion', 'predict', 'hidden', 'accelerate'].forEach(x => { if (t.indexOf(x) >= 0) words[x] = (words[x] || 0) + w; });
    });
    return { types, kws, words };
  }
  function build(legend, idx, o) {
    const lg = legend, tag = C.legendTag(lg), doms = lg.domains;
    const nameTags = {}; for (const k in defs) { const d = defs[k]; if (d.type === 'unit' && d.supertypes.indexOf('Champion') >= 0 && d.code) nameTags[String(d.name).split(',')[0].trim()] = 1; }
    const pool = Object.values(defs).filter(d => !d.test && !d.todo && d.code && (d.type === 'unit' || d.type === 'spell' || d.type === 'gear') && d.domains.length > 0 && d.domains.every(x => doms.indexOf(x) >= 0) && (d.supertypes.indexOf('Signature') < 0 || d.tags.indexOf(tag) >= 0));
    const champs = pool.filter(d => d.supertypes.indexOf('Champion') >= 0 && d.tags.indexOf(tag) >= 0 && d.supertypes.indexOf('Signature') < 0);
    const champ = champs.slice().sort((a, b) => (a.energy || 0) - (b.energy || 0) || a.id.localeCompare(b.id))[0];
    if (!champ) return null;
    const sigs = pool.filter(d => d.supertypes.indexOf('Signature') >= 0).sort((a, b) => (a.type === 'spell' ? 0 : 1) - (b.type === 'spell' ? 0 : 1) || a.id.localeCompare(b.id)).slice(0, 3);
    const th = themeOf(lg, tag, champs, sigs, nameTags);
    const spellTheme = (th.words.spell || 0) >= 2, gearTheme = (th.words.equipment || 0) + (th.words.gear || 0) + (th.words.attach || 0) >= 2 || (th.types.Equipment || 0) > 0;
    const qty = {}; let total = 0; const add = (d, n) => { const k = Math.min(3 - (qty[d.id] || 0), n, 40 - total); if (k > 0) { qty[d.id] = (qty[d.id] || 0) + k; total += k; } return k > 0 ? k : 0; };
    add(champ, 3);
    for (const d of sigs) add(d, Math.max(1, Math.floor(3 / sigs.length)));
    for (const d of champs.filter(d => d !== champ)) add(d, 1);
    const score = d => {
      let s = d.tags.indexOf(tag) >= 0 ? 4 : 0;
      for (const t of d.tags) { if (th.types[t]) s += 2 + Math.min(th.types[t], 4) * 0.3; else if (REGIONS.indexOf(t) >= 0 && (lg.tags.indexOf(t) >= 0 || champ.tags.indexOf(t) >= 0)) s += 0.6; }
      for (const k of Object.keys(d.keywords || {}).concat(kwOf(d.text))) if (th.kws[k]) { s += 1.3 + Math.min(th.kws[k], 4) * 0.2; break; }
      const t = lc(d.text); let hit = 0; for (const w in th.words) if (th.words[w] >= 2 && new RegExp('\\b' + w).test(t)) hit++; s += Math.min(hit, 2) * 0.7;
      Object.keys(th.types).forEach(k => { if (d.tags.indexOf(k) < 0 && t.indexOf(lc(k)) >= 0) s += 0.8; });   // "your Mechs ...": Karte arbeitet mit dem Typ
      s += d.type === 'unit' ? 1.6 : d.type === 'spell' ? (spellTheme ? 1.8 : 1) : (gearTheme ? 1.2 : 0.2);
      if (d.domains.length === 1) s += 0.3;
      const e = d.energy || 0; s += e >= 1 && e <= 4 ? 0.6 : 0; if (e > 6) s -= 1;
      return s;
    };
    const cand = pool.filter(d => d.supertypes.indexOf('Champion') < 0 && d.supertypes.indexOf('Signature') < 0).sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id));
    const cnt = { unit: 0, spell: 0, gear: 0 }; Object.keys(qty).forEach(k => { cnt[defs[k].type] += qty[k]; });
    const cap = { unit: 40, spell: spellTheme ? 18 : 12, gear: gearTheme ? 12 : 6 };
    const take = (d, n) => { const k = add(d, Math.min(n, cap[d.type] - cnt[d.type])); cnt[d.type] += k; return k; };
    // Mindestquoten: Interaktion (Zauber) und bei Equipment-Thema Ausruestung vor den Einheiten einplanen
    { let sp = cnt.spell; for (const d of cand) { if (sp >= (spellTheme ? 12 : 8) || total >= 40) break; if (d.type === 'spell' && (d.energy || 0) <= 5 && !qty[d.id]) sp += take(d, (d.energy || 0) <= 3 ? 3 : 2); }
      if (gearTheme) { let g = cnt.gear; for (const d of cand) { if (g >= 6 || total >= 40) break; if (d.type === 'gear' && !qty[d.id]) g += take(d, 3); } } }
    for (const [lo, hi, want] of CURVE) {
      let have = Object.keys(qty).reduce((n, k) => n + ((defs[k].energy || 0) >= lo && (defs[k].energy || 0) <= hi && defs[k].supertypes.indexOf('Champion') < 0 ? qty[k] : 0), 0);
      for (const d of cand) { if (have >= want || total >= 40) break; const e = d.energy || 0; if (e < lo || e > hi || qty[d.id]) continue; have += take(d, Math.min(e <= 4 ? 3 : 2, want - have)); }
    }
    for (const d of cand) { if (total >= 40) break; if (!qty[d.id]) take(d, 3); }
    for (const d of cand) { if (total >= 40) break; take(d, 1); }
    for (const d of cand) { if (total >= 40) break; add(d, 1); }   // Quoten gelockert, falls der Pool klein ist
    if (total !== 40) return null;
    // Runen nach Kartenverteilung (4..8 je Domaene; Mehrfarbige zaehlen anteilig)
    const runes = {};
    if (doms.length === 1) runes[doms[0]] = 12; else {
      const w = {}; doms.forEach(x => { w[x] = 0; }); Object.keys(qty).forEach(k => { const d = defs[k]; d.domains.forEach(x => { w[x] += qty[k] / d.domains.length; }); });
      const a = Math.max(4, Math.min(8, Math.round(12 * w[doms[0]] / ((w[doms[0]] + w[doms[1]]) || 1)))); runes[doms[0]] = a; runes[doms[1]] = 12 - a;
    }
    // Battlefields: aus dem eigenen Set (rotierend je Legende), keine Token-Battlefields, verschiedene Namen; Rest aus Origins
    const setBfs = o.set === 'OGN' ? OGN_BFS.filter(b => defs[b] && !defs[b].todo) : Object.values(defs).filter(d => d.type === 'battlefield' && !d.todo && !d.test && !isTok(d) && d.set === o.set && BAD_BF.indexOf(d.name) < 0).map(d => d.id).sort();   // Origins: bewaehrte neutrale Battlefields (ohne Spezialeffekte, die Standard-Testspiele stoeren)
    const bfPool = setBfs.length >= 3 ? setBfs.concat(OGN_BFS.filter(b => setBfs.indexOf(b) < 0)) : setBfs.concat(OGN_BFS), wrap = setBfs.length >= 3 ? setBfs.length : bfPool.length;
    const bfs = [], bfNames = []; for (let i = 0; bfs.length < 3 && i < bfPool.length * 2; i++) { const b = i < wrap ? bfPool[(idx * 3 + i) % wrap] : bfPool[i], bd = defs[b]; if (bd && !bd.todo && !isTok(bd) && bfs.indexOf(b) < 0 && bfNames.indexOf(bd.name) < 0) { bfs.push(b); bfNames.push(bd.name); } }
    const themeName = Object.keys(th.types).sort((a, b) => th.types[b] - th.types[a])[0] || Object.keys(th.kws).sort((a, b) => th.kws[b] - th.kws[a])[0] || 'Midrange';
    const id = o.idOf ? o.idOf(lg) : o.prefix + '_' + lg.id;
    return { id, name: lg.name + ' – ' + doms.join(' & '), legend: lg.id, champion: champ.id, domains: doms.slice(), runes, battlefields: bfs, main: Object.keys(qty).map(k => ({ defId: k, qty: qty[k] })),
      group: 'Set-Starter', archetype: (spellTheme && !gearTheme ? 'Spells' : gearTheme ? 'Equipment' : 'Midrange') + (/^(Equipment|Midrange|Spells)$/.test(themeName) ? '' : ' / ' + themeName), source: 'Custom build (synergy list), not a tournament deck', date: '2026-11-20' };
  }
  // o: { set: 'SFD', prefix: 'sfd', idOf?: legende -> deck-id } -> ein Starter-Deck je (fertiger) Legende des Sets ohne Meta-Liste
  C.makeStarterDecks = function (o) {
    const legends = Object.values(defs).filter(d => d.type === 'legend' && d.set === o.set && !d.todo && !d.test).sort((a, b) => a.code < b.code ? -1 : 1);
    legends.forEach((l, i) => { if (C.META_LEGENDS && C.META_LEGENDS[l.id]) return; const d = build(l, i, o); if (d) C.decks[d.id] = d; });
  };
  // Starter-Decks: verbotene Battlefields (Standard-Banliste) gegen legale tauschen (Karten/Champions bleiben, dann nur Hinweis `banned`)
  const fixBannedBf = d => {
    if (!C.bannedIn || !d.battlefields) return;
    const isBan = id => C.bannedIn({ battlefields: [id] }).length > 0;
    const spare = ['Seat of Power', 'Sunken Temple', "Targon's Peak", 'Veiled Temple', 'Abandoned Hall'].map(n => Object.values(defs).find(x => x.type === 'battlefield' && x.name === n && !x.todo)).filter(Boolean).map(x => x.id);
    d.battlefields = d.battlefields.map(b => { if (!isBan(b)) return b; const r = spare.find(x => d.battlefields.indexOf(x) < 0 && !isBan(x)); if (r) { spare.splice(spare.indexOf(r), 1); return r; } return b; });
  };
  // Gruppen setzen und Reihenfolge (Meta, Proving Grounds, Set-Starter) festlegen; idempotent, wird von jeder cards.zdecks.<set>.js am Ende aufgerufen
  C.finalizeDecks = function () {
    const D = C.decks, ids = Object.keys(D), PG = { annie: 'Annie', garen: 'Garen', lux: 'Lux', masteryi: 'Master Yi' };
    ids.forEach(k => { const d = D[k]; if (PG[k] && !d.group) { d.group = 'Proving Grounds'; d.archetype = d.archetype || 'Starter'; d.source = d.source || 'Riftbound Proving Grounds (Starter-Deck)'; d.date = d.date || '2025-10-01'; } if (!d.group) d.group = 'Set-Starter'; if (C.bannedIn) { fixBannedBf(d); const b = C.bannedIn(d); if (b.length) d.banned = b; else delete d.banned; } });
    const order = ['Meta', 'Proving Grounds', 'Set-Starter']; const rank = k => { const i = order.indexOf(D[k].group); return i < 0 ? 9 : i; };
    ids.map((k, i) => [k, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).forEach(p => { const d = D[p[0]]; delete D[p[0]]; D[p[0]] = d; });
  };
  C.makeStarterDecks({ set: 'OGN', prefix: 'ogn', idOf: l => 'ogn_' + l.id.replace(/^legend_/, '') });
})(typeof globalThis !== 'undefined' ? globalThis : this);
