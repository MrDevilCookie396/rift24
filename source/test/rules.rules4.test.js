// RULES4: Domaenen-Daten, Import-Fehlertexte, Reveal/Look-Sichtbarkeit, optionale ("may") Effekte. Lauf: node test/rules.rules4.test.js [aiGames=12]
const U = require('./rules.util'); const { E, I, RB, assert } = U; const defs = RB.Cards.defs;
const tests = []; const test = (name, fn) => tests.push([name, fn]);
function setup(seed) { const s = U.newGame(seed || 5); const A = s.active; s.phase = 'main'; return { s, A, B: 1 - A }; }
const byName = n => Object.values(defs).find(d => d.name === n);

// ---- 1. Domaenen
test('Bilgewater Tracker is Fury, The Good Stuff is Chaos (verified online: riftbound.gg / shonentcg)', () => {
  assert(defs[byName('Bilgewater Tracker').id].domains.join() === 'Fury', 'Tracker ' + byName('Bilgewater Tracker').domains);
  assert(byName('The Good Stuff').domains.join() === 'Chaos', 'Good Stuff ' + byName('The Good Stuff').domains);
  assert(byName('Blossoming Dreamroot').domains.join() === 'Calm', 'Dreamroot');
});
test('RAD single-domain cards 001-138 sit in the official domain blocks (23 per domain: Fury, Calm, Mind, Body, Chaos, Order)', () => {
  const B = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order'], bad = [];
  for (const d of Object.values(defs)) { const m = /^rad-(\d+)$/.exec(d.code || ''); if (!m || +m[1] > 138) continue; if (d.domains.join() !== B[Math.floor((+m[1] - 1) / 23)]) bad.push(d.code + ' ' + d.name + ' ' + d.domains); }
  assert(!bad.length, bad.join('; '));
});
test('Every set: single/dual-domain blocks are contiguous (no isolated domain outliers between same-domain neighbours)', () => {
  const bad = [];
  for (const set of ['ogn', 'sfd', 'unl', 'ven', 'rad']) {
    const l = Object.values(defs).filter(c => new RegExp('^' + set + '-\\d+$').test(c.code || '')).sort((a, b) => a.code.localeCompare(b.code));
    for (let i = 1; i < l.length - 1; i++) { const k = c => c.domains.join(); if (k(l[i - 1]) === k(l[i + 1]) && k(l[i]) !== k(l[i - 1]) && l[i - 1].domains.length) bad.push(l[i].code + ' ' + l[i].name); }
  }
  assert(!bad.length, bad.join('; '));
});
test('No unit/spell/gear with a power cost has empty domains', () => {
  const bad = Object.values(defs).filter(d => d.code && (d.type === 'unit' || d.type === 'spell' || d.type === 'gear') && !d.domains.length && !d.token && !d.todo && d.code !== 'rad-167' && (d.power || 0) > 0).map(d => d.code + ' ' + d.name);
  assert(!bad.length, bad.join('; '));
});
test('Import/validation error names the card and both domains', () => {
  const C = RB.Cards; const lg = Object.values(defs).find(d => d.type === 'legend' && d.domains.join('/') === 'Fury/Chaos');
  const body = Object.values(defs).find(d => d.type === 'unit' && d.domains.join() === 'Body' && d.code);
  const v = C.validateDeck({ legend: lg.id, champion: null, main: [{ defId: body.id, qty: 1 }], runes: { Fury: 6, Chaos: 6 }, battlefields: [] });
  assert(v.errors.some(e => e.indexOf(body.name + ' is Body, deck identity is Fury/Chaos') === 0), v.errors.join(' | '));
  const r = C.parseDeckText('3 Bilgewater Trucker'); assert(r.errors.some(e => /Bilgewater Tracker/.test(e)), 'suggestion: ' + r.errors.join('|'));
});
test('Meta decks use the real card data (no domain substitutions needed)', () => {
  const sub = Object.values(RB.Cards.decks).filter(d => d.note && /replaced \(card data domain\)/.test(d.note)).map(d => d.id + ': ' + d.note);
  assert(!sub.length, sub.join('; '));
});

// ---- 2./3. Reveal / Look
function viewEvents(s, me) { return E.viewFor(s, me).events; }
test('Trifarian Captain reveals the drawn card to the opponent (reveal event + log), unpicked cards stay private', () => {
  const { s, A, B } = setup(11); const pl = s.players[A];
  const tgt = byName('Hunting Dog'); assert(tgt, 'card'); const cap = U.put(s, A, 'trifarian_captain' in defs ? 'trifarian_captain' : byName('Trifarian Captain').id, 'hand');
  const t = [I.newCard(s, tgt.id, A, 'deck'), I.newCard(s, byName('Scorched Earth').id, A, 'deck'), I.newCard(s, byName('Hunting Dog').id, A, 'deck')];
  pl.deck.splice(0, 0, ...t.slice(0, 1)); // Hunting Dog on top
  s.players[A].pool.energy = 12; for (const d of ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order']) s.players[A].pool.power[d] = 3; I.run(s);
  const la = E.legalActions(s, A).find(a => a.type === 'play' && a.cardId === cap.id); assert(la, 'playable');
  E.applyAction(s, A, la);
  for (let i = 0; i < 40 && s.decision; i++) { const d = s.decision; if (d.kind === 'main') break;
    let a; const l = E.legalActions(s, d.player);
    if (d.kind === 'targets' && d.cards && d.candidates.length) a = { type: 'choose', ids: [d.candidates[0]] }; else a = l.find(x => x.type === 'pass') || l[0];
    const r = E.applyAction(s, d.player, a); if (!r.ok) break; }
  const ev = viewEvents(s, B).filter(e => e.type === 'reveal' && e.player === A);
  assert(ev.length && ev.some(e => (e.cards || []).some(c => c.defId === tgt.id)), 'opponent sees reveal event of the drawn card: ' + JSON.stringify(ev.map(e => e.cardName)));
  const look = viewEvents(s, B).filter(e => e.type === 'look' && e.player === A);
  assert(look.every(e => !(e.cards && e.cards.length) && !(e.cardIds && e.cardIds.length)), 'look event is private for the opponent');
});
test('Candlelit Sanctum: look is private; "may recycle" is an explicit yes/no choice', () => {
  const { s, A, B } = setup(12); const pl = s.players[A];
  const bf = s.battlefields[0]; bf.card = I.newCard(s, byName('The Candlelit Sanctum').id, bf.card ? bf.card.owner : A, 'bf'); 
  const top = [byName('Gust'), byName('Scorched Earth')].map(d => I.newCard(s, d.id, A, 'deck')); pl.deck.splice(0, 0, ...top);
  U.put(s, A, byName('Hunting Dog').id, 'bf0'); s.log.length = 0; if (s.events) s.events.length = 0;
  s.decision = null; I.conquer(s, A, bf, {}); I.run(s);
  const d = s.decision; assert(d && d.player === A && d.kind === 'option' && /Yes/.test(d.options[0]) && /No/.test(d.options[1]), 'asks yes/no first: ' + JSON.stringify(d && { k: d.kind, o: d.options, p: d.prompt }));
  const ov = E.viewFor(s, B); const ids = new Set(top.map(t => t.id)); const leak = JSON.stringify(ov).match(/"id":"[^"]+"[^{}]*"defId":"[^"]+"/g) || [];
  assert(!leak.some(x => ids.has(/"id":"([^"]+)"/.exec(x)[1])), 'id+defId of looked cards in opponent view');
  E.applyAction(s, A, { type: 'option', index: 1 });  // No
  assert(!s.decision || s.decision.player !== A || s.decision.kind !== 'targets', 'No skips the recycle choice');
  assert(s.players[A].deck[0].id === top[0].id || s.decision, 'deck order unchanged after "No"');
});

// ---- Leak-Scan ueber KI-Spiele (id-basiert) + Namen aus privaten look-Ereignissen in oeffentlichen Texten
function hiddenIds(s, viewer) { const o = s.players[1 - viewer], ids = new Set(); for (const z of ['hand', 'deck', 'runeDeck']) for (const c of o[z]) ids.add(c.id); const sees = (s.players[viewer].mods || []).some(m => m.type === 'seeFacedown');   // Scuttle Crab: verdeckte Karten legal sichtbar
  if (!sees) for (const b of s.battlefields) for (const h of (b.hidden || [])) if (h.owner !== viewer) ids.add(h.id); return ids; }
test('AI games: viewFor(opponent) never exposes identities of hidden cards (hand/deck/facedown) or private look results', () => {
  const N = +(process.argv[2] || 12), deckIds = Object.keys(RB.Cards.decks); let looks = 0, reveals = 0, checks = 0;
  const bad = [];
  for (let g = 0; g < N && bad.length < 6; g++) {
    const s = E.createGame({ seed: 4000 + g, quickStart: true, players: [{ deckId: deckIds[(g * 7) % deckIds.length] }, { deckId: deckIds[(g * 11 + 3) % deckIds.length] }] });
    let steps = 0, seenEv = 0;
    while (s.phase !== 'gameover' && steps++ < 2500) {
      const d = s.decision; if (!d) break; const p = d.player;
      let a = null; try { a = RB.AI.chooseAction(s, p, 'leicht'); } catch (e) { break; }
      const r = E.applyAction(s, p, a); if (!r.ok) { const la = E.legalActions(s, p).filter(x => x.type !== 'concede'); if (!la.length) break; E.applyAction(s, p, la[0]); }
      if (steps % 3) continue;
      // raw look events -> namen
      const evs = s.events || []; const lookNames = {};
      for (const e of evs) if (e.n > seenEv) { if (e.type === 'look' && e.cards) { looks++; lookNames[e.n] = { p: e.player, cards: e.cards }; } if (e.type === 'reveal') reveals++; }
      seenEv = evs.length ? evs[evs.length - 1].n : seenEv;
      for (let me = 0; me < 2; me++) {
        const H = hiddenIds(s, me), v = E.viewFor(s, me); checks++;
        let pe = null; const walk = (o, path) => { if (o && o.type && o.n && path.indexOf('events') > 0 && path.split('.').length === 3) pe = o; if (!o || typeof o !== 'object') return; if (Array.isArray(o)) { o.forEach((x, i) => walk(x, path + '[' + i + ']')); return; }
          if (o.type === 'reveal') return; if (path === 'view.decision' && ((s.events || []).slice(-60).some(e => e.type === 'reveal' && e.from === 'hand' && e.player === 1 - me) || /hand/i.test(o.prompt || ''))) return;   // Hand wurde zuvor oeffentlich aufgedeckt (Sabotage, Mindsplitter ...)
           if (typeof o.id === 'string' && H.has(o.id) && (o.defId || o.name) && !o.hidden) bad.push('seed ' + (4000 + g) + ' step ' + steps + ' viewer ' + me + ' prompt=' + (v.decision && v.decision.prompt) + ': ' + path + ' [' + JSON.stringify(path.indexOf('events[') > 0 ? v.events[+/events\[(\d+)/.exec(path)[1]] : '').slice(0, 260) + '] exposes ' + (o.defId || o.name));
          for (const k in o) if (k !== 'showed' && k !== '_show' && k !== 'show') walk(o[k], path + '.' + k); };
        // eigene Karten im eigenen Deck/Hand sind nicht versteckt: nur Gegner-Hidden pruefen; v.players[me]-Hand/Deck nicht betroffen (ids gehoeren Gegner)
        walk(v, 'view');
        for (const n in lookNames) { const L = lookNames[n]; if (L.p === me) continue;
          const mine = JSON.stringify(v.events.filter(e => e.n === +n)); for (const c of L.cards) if (mine.indexOf(c.id) >= 0 && mine.indexOf('"defId":"' + c.defId + '"') >= 0) bad.push('look event of ' + c.defId + ' visible to opponent'); }
      }
      if (bad.length) break;
    }
  }
  assert(!bad.length, bad.slice(0, 5).join('\n'));
  console.log('   (' + checks + ' view checks, ' + looks + ' look events, ' + reveals + ' reveal events)');
});

// ---- 4. "may"
const MAY_OK_WORDS = /askMay|askCards|min: 0|askOption|optional|\bmay\b|choose\b.*up to|confirm|c\.yes|ask:|cost.*optional|extra|targets/;
test('Every "may" in a card text uses an optional mechanism (askMay/askOption/askCards min 0/optional target/additional cost/up-to targets)', () => {
  const walk = (o, seen, out) => { if (!o || (typeof o !== 'object' && typeof o !== 'function') || seen.has(o)) return out; seen.add(o);
    if (typeof o === 'function') { out.push(o.toString()); return out; }
    if (o.min === 0 && (o.key || o.cand || o.prompt)) out.push('min: 0'); if (o.optional) out.push('optional');   // optionales Ziel (Skip moeglich)
    for (const k in o) { if (k === 'text' || k === 'textDe') continue; try { walk(o[k], seen, out); } catch (e) {} } return out; };
  const bad = [];
  for (const d of Object.values(defs)) {
    if (!d.text || d.todo || d.test) continue; const t = d.text.replace(/\([^)]*\)/g, '').replace(/[^.\n]*(additional cost|you may play|you may pay \[1\] to hide|from your trash|may play that card)[^.\n]*/gi, '');   // Spieler-initiierte Aktionen (Zusatzkosten-/Spiel-Varianten in legalActions) sind von Natur aus optional
    if (!/\b(you|they|an opponent) may\b|\bmay (play|pay|exhaust|discard|recycle|draw|move|banish|return|reveal|choose|put|ready|kill|give|attach|spend|have|look|swap|search|channel|buff|stun|trade|take|replace|do|add|deal|sacrifice|hide|turn|create|copy|use|activate|cast|equip|score)\b/i.test(t)) continue;
    const s = walk(d, new Set(), []).join('\n');
    const optional = /askMay|askOption|askCards|askRetry|askBf|mayPay|\.may\b|decline|yesNo|replay|replaceDeath|ask:|\bask\b/i.test(s) || /min: 0|optional/.test(s) || !!d.modes;
    if (!optional && /(trigger|steps|resolve|activated|on:)/.test(Object.keys(d).join(' ') + s.slice(0, 0)) || (!optional && (d.triggers || d.resolve || d.steps))) bad.push(d.code + ' ' + d.name + ' :: ' + t.replace(/\n/g, ' ').slice(0, 140));
  }
  assert(!bad.length, bad.length + ' cards: \n' + bad.join('\n'));
});

// ---- 5. Advertised min/max of targets decisions are acceptable (UI buttons must not fail)
test('targets decisions: min 0 accepts [], and the advertised min/max bounds contain an accepted choice (AI games incl. Seraphine deck)', () => {
  const N = +(process.argv[3] || 150), seenC = new Set(), deckIds = Object.keys(RB.Cards.decks), bad = []; let n = 0;
  const sera = deckIds.find(k => /seraphine/i.test(k));
  const okAct = (s, p, ids) => { const c = E.clone(s); return E.applyAction(c, p, { type: 'choose', ids }).ok; };
  const combos = (c, k, lim) => { const out = []; const go = (st, cur) => { if (out.length >= lim) return; if (cur.length === k) { out.push(cur.slice()); return; } for (let i = st; i < c.length; i++) { cur.push(c[i]); go(i + 1, cur); cur.pop(); } }; go(0, []); return out; };
  for (let g = 0; g < N && bad.length < 6; g++) {
    const s = E.createGame({ seed: 7000 + g, quickStart: true, players: [{ deckId: g % 2 && sera ? sera : deckIds[(g * 5) % deckIds.length] }, { deckId: sera && g % 3 === 0 ? sera : deckIds[(g * 9 + 1) % deckIds.length] }] });
    let steps = 0;
    while (s.phase !== 'gameover' && steps++ < 2500 && bad.length < 6) {
      const d = s.decision; if (!d) break; const p = d.player;
      if (d.kind === 'targets' && !d.info) { n++;
        if (d.min === 0 && !okAct(s, p, [])) bad.push('seed ' + (7000 + g) + ' step ' + steps + ': min 0 but [] rejected (' + d.prompt + ')');
        if (d.max >= 1 && d.min <= 1 && d.candidates && (!d.sizes || d.sizes.indexOf(1) >= 0)) for (const id of d.candidates) { if (!okAct(s, p, [id])) { const k = 'cand ' + d.forCard + '|' + d.prompt; if (!seenC.has(k)) { seenC.add(k); bad.push('seed ' + (7000 + g) + ' step ' + steps + ': candidate ' + id + ' rejected alone (min ' + d.min + ' max ' + d.max + ', ' + d.prompt + ')'); } } }
        for (const k of [d.min, d.max]) { if (k === 0) continue; const cs = combos(d.candidates, k, 400); if (cs.length && !cs.some(ids => okAct(s, p, ids))) bad.push('seed ' + (7000 + g) + ': no accepted choice of size ' + k + ' (' + d.prompt + ')'); }
      }
      let a = null; try { a = RB.AI.chooseAction(s, p, 'leicht'); } catch (e) { break; }
      const r = E.applyAction(s, p, a); if (!r.ok) { const la = E.legalActions(s, p).filter(x => x.type !== 'concede'); if (!la.length) break; E.applyAction(s, p, la[0]); }
    }
  }
  assert(!bad.length, bad.slice(0, 4).join('\n')); console.log('   (' + n + ' targets decisions checked)');
});

let fail = 0; for (const [n, f] of tests) { try { f(); console.log('ok   ' + n); } catch (e) { fail++; console.log('FAIL ' + n + '\n     ' + String(e.message).split('\n').join('\n     ')); } }
console.log(fail ? fail + ' FAILED' : 'all ' + tests.length + ' passed'); process.exit(fail ? 1 : 0);
