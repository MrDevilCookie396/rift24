// Spielort bei Effekten ohne Ortsangabe (CR 355.2.a, 420.3.b, 811.1.d.5, 822.1.c). node test/rules.playloc.test.js
const RB = require('./load'), U = require('./rules.util');
const E = RB.Engine, I = U.I;
let failed = 0;
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); };
const test = (n, f) => { try { f(); console.log('ok   ' + n); } catch (e) { failed++; console.log('FAIL ' + n + ' :: ' + e.message); } };
const BIG = Object.keys(RB.Cards.defs).find(k => { const d = RB.Cards.defs[k]; return d.type === 'unit' && d.might >= 7 && !d.triggers && !d.text; });
const PLAIN = BIG || 'mystic_poro';

// Testaufbau: leeres Brett, volle Pools
function game() {
  const s = U.newGame(7); s.decision = null;
  const A = s.active, B = 1 - A;
  s.chain = []; s.tasks = []; s.pendingTriggers = []; s.pendingSel = null;
  for (const b of s.battlefields) { b.units = []; b.controller = null; b.contested = false; b.hidden = []; }
  for (const p of s.players) { p.base = []; p.trash = []; p.pool.energy = 20; for (const d of ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order']) p.pool.power[d] = 5; }
  return { s, A, B };
}
// Treibt Entscheidungen; gibt die Ortsfrage(n) zurueck. pickLoc: Label-Regex
function drive(s, pickId, pickLoc) {
  const asked = [];
  for (let g = 0; g < 60; g++) {
    I.run(s); const d = s.decision; if (!d || (d.kind === 'main' && !s.chain.length && !s.tasks.length)) break;
    const la = E.legalActions(s, d.player); let a;
    if (d.kind === 'targets') a = { type: 'choose', ids: (d.candidates || []).indexOf(pickId) >= 0 ? [pickId] : (d.candidates || []).slice(0, d.min || 0) };
    else if (d.kind === 'option') { const loc = d.key === '_to' || /: Where to\?$/.test(d.prompt); if (loc) asked.push({ player: d.player, options: d.options.slice() });
      const i = loc && pickLoc ? d.options.findIndex(o => pickLoc.test(o)) : 0; a = { type: 'option', index: Math.max(0, i) }; }
    else a = la.find(x => x.type === 'pass') || la[0];
    const r = E.applyAction(s, d.player, a); if (!r.ok) throw new Error(r.error + ' @ ' + d.prompt);
  }
  return asked;
}
const bfn = (s, i) => I.E.bfName(s, 'bf' + i);
const re = (s, i) => new RegExp('^' + bfn(s, i).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$');
const zoneOf = (s, id) => I.getCard(s, id).zone;

// Kharox auf dem Brett wird Empowered -> Gegner burnt 3 (Deck vorbereitet) -> Einheit aus seinem Trash spielen
function kharox(cfg) {
  const { s, A, B } = game();
  const k = U.put(s, A, 'kharox', cfg.kharoxAt); const v = U.put(s, B, cfg.victim || PLAIN, 'trash');
  if (cfg.setup) cfg.setup(s, A, B);
  s.decision = null; I.E.empower(s, k, A);
  return { s, A, B, v };
}
function defendingShowdown(s, A, B) {
  s.battlefields[0].controller = A; s.battlefields[0].contested = true;
  U.put(s, A, PLAIN, 'bf0'); U.put(s, B, PLAIN, 'bf0');
  s.showdown = { bf: 'bf0', attacker: B, defender: A, combat: true, stage: 'focus', focus: A, passes: 0 };
}

test('Kharox during a showdown: the unit may go straight into the fight (controlled battlefield) or to base', () => {
  const t = kharox({ kharoxAt: 'bf0', setup: defendingShowdown });
  const asked = drive(t.s, t.v.id, re(t.s, 0));
  assert(asked.length === 1 && asked[0].options.length === 2 && asked[0].options.includes('Base'), 'choice offered: ' + JSON.stringify(asked));
  assert(zoneOf(t.s, t.v.id) === 'bf0', 'unit entered the fight, zone=' + zoneOf(t.s, t.v.id));
});
test('Kharox: Base stays selectable', () => {
  const t = kharox({ kharoxAt: 'base', setup: (s, A) => { s.battlefields[1].controller = A; U.put(s, A, PLAIN, 'bf1'); } });
  drive(t.s, t.v.id, /^Base$/); assert(zoneOf(t.s, t.v.id) === 'base', zoneOf(t.s, t.v.id));
});
test('Kharox: attacking an enemy battlefield does not make it a legal location (no Ambush)', () => {
  const t = kharox({ kharoxAt: 'base', setup: (s, A, B) => { s.battlefields[0].controller = B; U.put(s, B, PLAIN, 'bf0'); U.put(s, A, PLAIN, 'bf0'); } });
  const asked = drive(t.s, t.v.id); assert(!asked.length, 'only base, no question: ' + JSON.stringify(asked)); assert(zoneOf(t.s, t.v.id) === 'base', zoneOf(t.s, t.v.id));
});
test('Kharox: an [Ambush] unit may join a battlefield where you have units (822.1.c)', () => {
  const amb = Object.keys(RB.Cards.defs).find(k => (RB.Cards.defs[k].keywords || {}).Ambush && RB.Cards.defs[k].type === 'unit' && !/additional cost/.test(RB.Cards.defs[k].text));
  const t = kharox({ kharoxAt: 'base', victim: amb, setup: (s, A, B) => { s.battlefields[0].controller = B; U.put(s, B, PLAIN, 'bf0'); U.put(s, A, PLAIN, 'bf0'); } });
  const asked = drive(t.s, t.v.id, re(t.s, 0)); assert(asked.length && asked[0].options.includes(bfn(t.s, 0)), JSON.stringify(asked));
});
test('The Harrowing (no location in the text): choice between base and controlled battlefield', () => {
  const { s, A } = game(); s.battlefields[1].controller = A; U.put(s, A, PLAIN, 'bf1');
  const h = U.put(s, A, 'the_harrowing', 'hand'), v = U.put(s, A, 'mystic_poro', 'trash');
  s.decision = null; I.run(s); const a = E.legalActions(s, A).find(x => x.type === 'play' && x.cardId === h.id); assert(a, 'playable');
  assert(E.applyAction(s, A, a).ok, 'play'); const asked = drive(s, v.id, re(s, 1));
  assert(asked.length === 1, 'asked: ' + JSON.stringify(asked)); assert(zoneOf(s, v.id) === 'bf1', zoneOf(s, v.id));
});
test('Token effect without location (Desert\'s Call) asks; "to your base" (Hunting Dog) does not', () => {
  const { s, A } = game(); s.battlefields[1].controller = A; U.put(s, A, PLAIN, 'bf1');
  const h = U.put(s, A, 'deserts_call', 'hand'); s.decision = null; I.run(s);
  assert(E.applyAction(s, A, E.legalActions(s, A).find(x => x.type === 'play' && x.cardId === h.id && !x.extra)).ok, 'play');
  const asked = drive(s, null, re(s, 1)); assert(asked.length === 1, JSON.stringify(asked));
  assert(s.battlefields[1].units.some(u => u.defId === 'sand_soldier'), 'soldier at bf1');
  const g = game(); g.s.battlefields[1].controller = g.A; U.put(g.s, g.A, PLAIN, 'bf1');
  const dog = U.put(g.s, g.A, 'hunting_dog', 'base'); g.s.decision = null; I.E.kill(g.s, dog);
  assert(!drive(g.s).length, 'no question'); assert(g.s.players[g.A].base.some(u => u.defId === 'bird'), 'bird in base');
});
test('Explicit "to your base" unit effect (Tail-Cloaked Matriarch) is unchanged', () => {
  const { s, A } = game(); s.battlefields[0].controller = A;
  const m = U.put(s, A, 'tail_cloaked_matriarch', 'bf0'), v = U.put(s, A, 'mystic_poro', 'trash'); s.decision = null; I.E.empower(s, m, A);
  assert(!drive(s, v.id).length, 'no location question'); assert(zoneOf(s, v.id) === 'base', zoneOf(s, v.id));
});
test('Hidden spell that plays a unit token: only at the battlefield it was hidden at (811.1.d.5)', () => {
  const { s, A } = game(); for (const i of [0, 1]) { s.battlefields[i].controller = A; U.put(s, A, PLAIN, 'bf' + i); }
  const c = I.newCard(s, 'guards', A, 'hidden'); c.controller = A; c.hiddenAt = 'bf0'; c.hiddenTurn = 0; s.battlefields[0].hidden = [c]; s.turn = Math.max(s.turn, 3);
  s.decision = null; I.run(s); const a = E.legalActions(s, A).find(x => x.type === 'play' && x.cardId === c.id); assert(a, 'playable');
  assert(E.applyAction(s, A, a).ok, 'play'); assert(!drive(s).length, 'no location question');
  assert(s.battlefields[0].units.some(u => u.defId === 'sand_soldier'), 'soldier at bf0');
});
console.log(failed ? failed + ' FAILED' : 'ALL PASSED'); process.exit(failed ? 1 : 0);
