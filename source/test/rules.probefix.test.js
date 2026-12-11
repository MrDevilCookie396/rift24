// Regressions for audit/PROBE_FIXES.md (cardprobe audit flags). Run: node test/rules.probefix.test.js
const U = require('./rules.util'); const { E, I, RB, assert } = U; const defs = RB.Cards.defs;
const byCode = c => Object.values(defs).find(d => d.code === c || d.id === c);
const tests = []; const test = (n, f) => tests.push([n, f]);
const fresh = () => { const s = U.newGame(5), A = s.active; s.phase = 'main'; s.decision = null; I.getBf(s, 'bf0').controller = A; return { s, A, B: 1 - A }; };
const settle = s => { for (let i = 0; i < 40; i++) { I.run(s); const d = s.decision; if (!d || d.kind === 'main') return; const la = E.legalActions(s, d.player); const r = E.applyAction(s, d.player, la.find(a => a.type === 'pass') || la[0]); if (!r.ok) return; } };
const logs = (s, from) => s.log.slice(from).map(e => e.text);

for (const [id, what] of [['shen_leader_of_the_kinkou_order', 'pts'], ['shen_scourge_of_shadows', 'hand']]) for (const others of [0, 1, 2]) test('Shen (' + what + '): hold with ' + others + ' other friendly units here', () => {
  const { s, A } = fresh(); U.put(s, A, id, 'bf0'); for (let i = 0; i < others; i++) U.put(s, A, 'shipyard_skulker', 'bf0'); U.put(s, 1 - A, 'shipyard_skulker', 'bf0');
  const p0 = s.players[A].points, h0 = s.players[A].hand.length; I.fire(s, { type: 'hold', player: A, bf: 'bf0' }); settle(s);
  const got = what === 'pts' ? s.players[A].points - p0 : s.players[A].hand.length - h0;
  assert(got === (others === 1 ? 1 : 0), id + ' others=' + others + ' got ' + got);
});

test('Bellows Breath: units at the two bases are not "the same location"', () => {
  const { s, A, B } = fresh(); const mine = U.put(s, A, 'shipyard_skulker', 'base'), theirs = U.put(s, B, 'shipyard_skulker', 'base'), mine2 = U.put(s, A, 'shipyard_skulker', 'base');
  const d = byCode('sfd-080'); assert(d && d.targets.length === 3, 'bellows def'); const t = d.targets[1];
  const c = { E: I.E || E, state: s, choices: { u1: [mine.id] }, ids: x => x };
  const cand = t.cand(Object.assign(RB.Engine._.makeCtx ? RB.Engine._.makeCtx(s, { controller: A, defId: d.id, cardId: 1, kind: 'spell' }) : c, { choices: { u1: [mine.id] } }));
  assert(cand.indexOf(theirs.id) < 0, 'enemy base unit offered'); assert(cand.indexOf(mine2.id) >= 0, 'own other base unit missing');
});

test('Riven: Spend-Buff options are not offered while unbuffed', () => {
  const { s, A, B } = fresh(); const r = U.put(s, A, 'riven_broken_blade', 'bf0'); U.put(s, B, 'shipyard_skulker', 'bf0');
  const n0 = s.log.length; I.fire(s, { type: 'exhausted', player: A, cardId: r.id }); I.run(s);
  assert(!s.decision || s.decision.kind !== 'option', 'a choice was offered although only "Buff me" is possible'); assert(r.buffed, 'Riven should have buffed itself (the only legal option)');
});

test('Lillia, Fae Fawn: Sprite play is logged once per move', () => {
  const { s, A } = fresh(); const l = U.put(s, A, 'lillia_fae_fawn', 'base'); const n0 = s.log.length;
  I.fire(s, { type: 'move', player: A, cardId: l.id, from: 'base', to: 'bf0' }); settle(s);
  const k = logs(s, n0).filter(t => /plays a Sprite token/.test(t)).length; assert(k === 1, 'Sprite play lines: ' + k);
});

test('The Papertree: holding channels 1 exhausted Rune for each player', () => {
  const { s, A, B } = fresh(); const bf = I.getBf(s, 'bf0'); bf.card.defId = 'sfd-219'; if (defs[bf.card.defId] === undefined) bf.card.defId = 'bf_papertree';
  const r0 = [s.players[A].runes.length, s.players[B].runes.length]; I.fire(s, { type: 'hold', player: A, bf: 'bf0' }); settle(s);
  assert(s.players[A].runes.length === r0[0] + 1 && s.players[B].runes.length === r0[1] + 1, 'runes ' + r0 + ' -> ' + [s.players[A].runes.length, s.players[B].runes.length]);
});

test('Sivir, Ambitious: the excess-damage conquer trigger is optional', () => {
  const d = byCode('sfd-120'); assert(d.triggers[0].targets[0].min === 0, 'target must allow declining');
});

test('Yordle, Heart of the Tempest: trigger label does not name Kennen', () => { const d = byCode('ven-155'); assert(!/Kennen/.test(JSON.stringify(d.triggers.map(t => t.text))), 'wrong name in trigger label'); });

test('Icathian Rain: printed text matches the 6x repeat', () => assert(/6 times/.test(byCode('ogn-248').text), byCode('ogn-248').text));

test('no German log/prompt fragments in engine log of a token play', () => {
  const { s, A } = fresh(); const n0 = s.log.length; U.put(s, A, 'mystic_poro', 'bf0'); I.fire(s, { type: 'move', player: A, cardId: 0, from: 'base', to: 'bf0' }); settle(s);
  assert(!logs(s, n0).some(t => / zu |verteidige/.test(t)), 'German in log');
});

let fail = 0; for (const [n, f] of tests) { try { f(); console.log('ok   ' + n); } catch (e) { fail++; console.log('FAIL ' + n + ': ' + e.message); } }
console.log(fail ? fail + ' FAILED' : 'all ' + tests.length + ' passed'); process.exit(fail ? 1 : 0);
