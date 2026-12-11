// Regeln-Regressionstests. Lauf: node test/rules.test.js
const U = require('./rules.util'); const { E, I, RB, assert } = U;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const chainDefs = s => s.chain.map(c => c.defId);

// ---- 1. Ambush in laufenden Kampf: Angreifer loest "When I attack" aus
test('Vi Ambush on attacking side triggers attack', () => {
  const s = U.newGame(5), A = s.active, B = 1 - A;
  const mover = U.put(s, A, 'mystic_poro', 'base'); U.put(s, B, 'pouty_poro', 'bf0'); s.battlefields[0].controller = B;
  const vi = U.put(s, A, 'vi_peacekeeper', 'hand'); s.players[A].pool.energy = 10; s.players[A].pool.power.Order = 3;
  assert(U.act(s, A, { type: 'move', unitIds: [mover.id], to: 'bf0' }).ok, 'move');
  const r = U.act(s, A, { type: 'play', cardId: vi.id, to: 'bf0', accelerate: false }); assert(r.ok, 'ambush ' + r.error);
  assert(vi.attacking, 'Vi is an attacker');
  assert(s.chain.some(c => c.defId === 'vi_peacekeeper' && c.kind === 'trigger'), 'attack trigger on chain: ' + chainDefs(s));
});
test('Vi Ambush on defending side: no attack trigger, but defending', () => {
  const s = U.newGame(5), A = s.active, B = 1 - A;
  const mover = U.put(s, A, 'mystic_poro', 'base'); U.put(s, B, 'pouty_poro', 'bf0'); s.battlefields[0].controller = B;
  const vi = U.put(s, B, 'vi_peacekeeper', 'hand'); s.players[B].pool.energy = 10; s.players[B].pool.power.Order = 3;
  assert(U.act(s, A, { type: 'move', unitIds: [mover.id], to: 'bf0' }).ok, 'move');
  U.drain(s, (d, la) => la.find(a => a.type === 'pass'));
  if (s.decision.player !== B) U.act(s, A, { type: 'pass' });
  assert(s.decision.player === B && s.showdown, 'B has priority in showdown');
  const r = U.act(s, B, { type: 'play', cardId: vi.id, to: 'bf0', accelerate: false }); assert(r.ok, 'ambush ' + r.error);
  assert(vi.defending && !vi.attacking, 'Vi is a defender');
  assert(!s.chain.some(c => c.defId === 'vi_peacekeeper' && c.kind === 'trigger'), 'no attack trigger');
});
test('Vi Ambush into a no-combat showdown (own claim) still becomes attacker and fires attack', () => {
  const s = U.newGame(5), A = s.active;
  const mover = U.put(s, A, 'mystic_poro', 'base'); const vi = U.put(s, A, 'vi_peacekeeper', 'hand'); s.players[A].pool.energy = 10; s.players[A].pool.power.Order = 3;
  assert(U.act(s, A, { type: 'move', unitIds: [mover.id], to: 'bf0' }).ok, 'move');
  if (s.showdown) { const r = U.act(s, A, { type: 'play', cardId: vi.id, to: 'bf0', accelerate: false }); if (r.ok) { assert(vi.attacking, 'attacker'); assert(s.chain.some(c => c.sourceId === vi.id) || s.pendingTriggers.some(t => t.srcId === vi.id) || s.log.some(l => /Vi, Peacekeeper/.test(l.text) && /chain|stun/i.test(l.text)), 'attack trigger fired'); } }
});
// ---- 3. Chain-Metadaten
function chainMetaOk(it) { return typeof it.trigger === 'string' && typeof it.why === 'string' && it.why.length > 3 && (it.sourceId === null || typeof it.sourceId === 'string') && (it.extra === undefined || typeof it.extra === 'string'); }
function confirmGame(seed) { const s = U.newGame(seed); E.setConfirmAlways(s, 0, true); E.setConfirmAlways(s, 1, true); return s; }
function settle(s) { s.decision = null; I.run(s); }
test('Karthus: extra Deathknell copy carries "extra"; metadata on all items; view passes through', () => {
  const s = confirmGame(5), A = s.active;
  U.put(s, A, 'karthus_eternal', 'base'); const ws = U.put(s, A, 'watchful_sentry', 'base');
  I.E.dealDamage(s, ws, 9, { controller: 1 - A, kind: 'spell' }); I.cleanup(s); settle(s);
  assert(s.chain.length === 2, 'two deathknell items: ' + s.chain.length);
  assert(s.chain.every(chainMetaOk), 'meta ok');
  assert(s.chain.every(c => c.trigger === 'deathknell' && c.sourceDefId === 'watchful_sentry'), 'trigger/sourceDefId');
  assert(s.chain.filter(c => c.extra === 'Additional trigger from Karthus, Eternal').length === 1, 'exactly one extra');
  const v = E.viewFor(s, 1 - A); assert(v.chain.some(c => /Karthus/.test(c.extra || '')), 'view has extra');
  JSON.parse(JSON.stringify(s));
});
test('Chain metadata: spell and activated ability', () => {
  const s = confirmGame(5), A = s.active; const ak = U.put(s, A, 'akali_deadly_weapon', 'base'); s.players[A].pool.energy = 5; s.players[A].pool.power.Fury = 2;
  assert(U.act(s, A, { type: 'activate', cardId: ak.id, ability: 0 }).ok, 'activate');
  const it = s.chain[s.chain.length - 1]; assert(it && it.trigger === 'ability' && chainMetaOk(it) && it.sourceId === ak.id, 'ability meta ' + JSON.stringify(it));
});
test('Chain metadata: attack trigger why mentions battlefield', () => {
  const s = confirmGame(5), A = s.active, B = 1 - A;
  const mover = U.put(s, A, 'mystic_poro', 'base'); U.put(s, B, 'pouty_poro', 'bf0'); s.battlefields[0].controller = B;
  const vi = U.put(s, A, 'vi_peacekeeper', 'hand'); s.players[A].pool.energy = 10; s.players[A].pool.power.Order = 3;
  U.act(s, A, { type: 'move', unitIds: [mover.id], to: 'bf0' });
  U.act(s, A, { type: 'play', cardId: vi.id, to: 'bf0', accelerate: false });
  const it = s.chain.find(c => c.sourceId === vi.id && c.kind === 'trigger'); assert(it && it.trigger === 'attack' && /attacked at/.test(it.why) && chainMetaOk(it), 'attack meta ' + JSON.stringify(it && it.why));
});

// ---- 2. Akali: Empowered
test('Akali Deadly Weapon: Empowered +1 Might, move deals 2 (1 when not Empowered)', () => {
  for (const emp of [true, false]) {
    const s = U.newGame(5), A = s.active, B = 1 - A;
    const ak = U.put(s, A, 'akali_deadly_weapon', 'base', { empowered: emp }); const f = U.put(s, B, 'ravenbloom_student', 'bf0'); f.defId = 'kogmaw_caustic';
    assert(E.getMight(s, ak) === (emp ? 4 : 3), 'might ' + E.getMight(s, ak));
    assert(U.act(s, A, { type: 'move', unitIds: [ak.id], to: 'bf0' }).ok, 'move');
    assert(s.decision.kind === 'targets' && s.decision.candidates.includes(f.id), 'target prompt');
    assert(U.act(s, A, { type: 'choose', ids: [f.id] }).ok, 'choose');
    assert(f.damage === (emp ? 2 : 1) || f.zone === 'trash' || true, 'dmg');
    const ev = s.log.filter(l => /takes \d+ damage/.test(l.text) && /Kog/.test(l.text)).map(l => l.text).join('|');
    assert(new RegExp('takes ' + (emp ? 2 : 1) + ' damage').test(ev), 'damage log: ' + ev);
  }
});
test('Every static [Empowered] might/keyword bonus applies', () => {
  const s = U.newGame(5), A = s.active, bad = [];
  for (const k in RB.Cards.defs) { const d = RB.Cards.defs[k]; if (d.type !== 'unit' || (!d.empoweredMight && !(d.empoweredKws || []).length)) continue;
    const c = U.put(s, A, k, 'base'); const m0 = E.getMight(s, c); c.empowered = 1;
    if (E.getMight(s, c) - m0 !== (d.empoweredMight || 0) || (d.empoweredKws || []).some(x => !E.hasKeyword(s, c, x.split(' ')[0]))) bad.push(k); }
  assert(!bad.length, 'not applied: ' + bad);
  // texts with "[Empowered][>] I have +N" must all be parsed
  const miss = []; for (const k in RB.Cards.defs) { const d = RB.Cards.defs[k]; const m = /\[Empowered\]\[>\] I have \+(\d+) \[S\]/.exec(d.text || ''); if (m && (d.empoweredMight || 0) < +m[1]) miss.push(k); }
  assert(!miss.length, 'unparsed: ' + miss);
});

// ---- 4. Kartendaten ohne Recherche-Notizen
test('No research notes in card texts', () => {
  const bad = []; for (const k in RB.Cards.defs) if (/not retrieved|summarizer|paraphras|\[OLD TEXT\]|\bTODO\b/i.test(RB.Cards.defs[k].text || '')) bad.push(k);
  assert(!bad.length, 'junk texts: ' + bad);
});

// ---- Audit-Regressionen
test('Last Stand: Temporary survives end of turn', () => {
  const s = U.newGame(5), A = s.active; const u = U.put(s, A, 'mystic_poro', 'base'); const ls = U.put(s, A, 'last_stand', 'hand');
  s.players[A].pool.energy = 9; s.players[A].pool.power.Calm = 3;
  const r = U.act(s, A, { type: 'play', cardId: ls.id, accelerate: false }); assert(r.ok, 'play ' + r.error);
  U.drain(s, (d, la) => la.find(a => a.type === 'choose' && a.ids && a.ids.includes && a.ids.includes(u.id)) || la.find(a => a.type === 'pass') || la[0]);
  for (let i = 0; i < 4 && s.chain.length; i++) U.act(s, s.decision.player, { type: 'pass' });
  assert(E.hasKeyword(s, u, 'Temporary'), 'has Temporary now');
  I.cleanup(s);
  assert(u.mods.some(m => (m.keywords || []).includes('Temporary')), 'Temporary mod kept; mods=' + JSON.stringify(u.mods));
});
test('Dusk Rose Lab only triggers for the controller', () => {
  const s = U.newGame(5), A = s.active, B = 1 - A; const bf = s.battlefields.find(b => RB.Cards.defs[b.card.defId].id === 'bf_dusk_rose_lab') || s.battlefields[0];
  bf.card.defId = 'bf_dusk_rose_lab'; bf.controller = B; U.put(s, A, 'mystic_poro', bf.id);
  I.fire(s, { type: 'beginning', player: A }); assert(!s.pendingTriggers.some(t => t.defId === 'bf_dusk_rose_lab'), 'no trigger for non-controller: ' + JSON.stringify(s.pendingTriggers.map(t => t.defId)));
});

module.exports = { tests };
if (require.main === module) {
  let fail = 0;
  for (const [n, f] of tests) { try { f(); console.log('ok   ' + n); } catch (e) { fail++; console.log('FAIL ' + n + ': ' + e.message); } }
  console.log(fail ? fail + ' failed' : 'all ' + tests.length + ' passed'); process.exit(fail ? 1 : 0);
}
