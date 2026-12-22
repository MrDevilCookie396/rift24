// Equipment-Effektzeilen (Datenimport-Luecke): jede Karte wirkt nur, solange sie angelegt ist. Lauf: node test/rules.equipfx.test.js
const U = require('./rules.util'); const { E, I, RB, assert } = U; const IE = I.E; const defs = RB.Cards.defs;
const tests = []; const test = (name, fn) => tests.push([name, fn]);
function setup(seed) { const s = U.newGame(seed || 5); const A = s.active; s.phase = 'main'; s.decision = null; s.battlefields[0].controller = A; return { s, A, B: 1 - A }; }
const go = (s, pick) => {
  for (let g = 0; g < 40; g++) { if (s.decision && s.decision.kind === 'main' && !s.chain.length) s.decision = null; I.run(s); const d = s.decision; if (!d || (d.kind === 'main' && !s.chain.length)) break; const la = E.legalActions(s, d.player); let a = (pick && pick(d, la)); if (!a && d.kind === 'targets') a = { type: 'choose', ids: (d.candidates || []).slice(0, d.min || 0) }; if (!a && d.kind === 'option') a = { type: 'option', index: 0 }; a = a || la.find(x => x.type === 'pass') || la[0]; const r = E.applyAction(s, d.player, a); if (!r.ok) throw new Error('go: ' + r.error); } };
const fire = (s, ev) => { s.decision = null; I.fire(s, ev); go(s); };
const rig = (id, o) => { const t = setup(); t.u = U.put(t.s, t.A, 'mystic_poro', 'bf0'); t.g = U.put(t.s, t.A, id, 'base'); if (!(o && o.noAttach)) { assert(IE.attach(t.s, t.g, t.u), 'attach'); } go(t.s); return t; };
const BIG = Object.keys(defs).find(k => defs[k].type === 'unit' && defs[k].might >= 7 && !defs[k].triggers && !defs[k].keywords.Temporary && !defs[k].keywords.Hidden && !/When|Deathknell/.test(defs[k].text));
const pts = (s, p) => s.players[p].points;
const hold = (s, A) => fire(s, { type: 'hold', player: A, bf: 'bf0' }), conquer = (s, A, x) => fire(s, Object.assign({ type: 'conquer', player: A, bf: 'bf0' }, x || {}));

test('text: all printed effect lines present', () => {
  const need = { trinity_force: 'score 1 point', boneshiver: 'channel 1 rune', dorans_ring: 'discard 1', cull: 'Gold gear token', last_rites: 'from your trash', recurve_bow: 'deal 2 to an enemy', eye_of_the_herald: 'Recruit', forgefire_cape: 'all enemy units', rabadons_deathcrown: '3 Bonus Damage', skyfall_of_areion: 'hold effects', blighted_battleaxe: 'unattach', hextech_gauntlets: 'excess damage', jagged_cutlass: "can't be moved", hand_hammer: 'exactly one other', pendulum_blade: 'move to a battlefield', sacred_shears: 'Draw 1', brutalizer: 'additional +2', warmogs_armor: 'buff me', world_atlas: 'two Gold', hunters_machete: '[Hunt]', soul_sword: 'Level 3' };
  for (const k in need) assert(defs[k].text.indexOf(need[k]) >= 0, k + ' text: ' + defs[k].text);
});
test('Trinity Force: hold scores 1 (not when unattached)', () => {
  const { s, A } = rig('trinity_force'); const p0 = pts(s, A); hold(s, A); assert(pts(s, A) === p0 + 1, 'scored');
  const t = rig('trinity_force', { noAttach: true }); const q0 = pts(t.s, t.A); hold(t.s, t.A); assert(pts(t.s, t.A) === q0, 'no score unattached');
});
test('Boneshiver: conquer channels 1 rune exhausted', () => {
  const { s, A } = rig('boneshiver'); const r0 = s.players[A].runes.length; conquer(s, A);
  assert(s.players[A].runes.length === r0 + 1 && s.players[A].runes[s.players[A].runes.length - 1].exhausted, 'rune channelled exhausted');
  const t = rig('boneshiver', { noAttach: true }); const q0 = t.s.players[t.A].runes.length; conquer(t.s, t.A); assert(t.s.players[t.A].runes.length === q0, 'unattached: nothing');
});
test("Doran's Ring: conquer discards 1 then draws 1", () => {
  const { s, A } = rig('dorans_ring'); const h = s.players[A].hand.length, tr = s.players[A].trash.length; conquer(s, A);
  assert(s.players[A].hand.length === h && s.players[A].trash.length === tr + 1, 'discard1 draw1');
});
test('Cull: conquer plays an exhausted Gold gear token', () => {
  const { s, A } = rig('cull'); const n = () => s.players[A].base.filter(c => c.defId === 'gold').length; const n0 = n(); conquer(s, A);
  assert(n() === n0 + 1 && s.players[A].base.filter(c => c.defId === 'gold').every(c => c.exhausted), 'gold');
  const t = rig('cull', { noAttach: true }); const m0 = t.s.players[t.A].base.filter(c => c.defId === 'gold').length; conquer(t.s, t.A); assert(t.s.players[t.A].base.filter(c => c.defId === 'gold').length === m0, 'unattached none');
});
test('Last Rites: conquer and hold may play a unit from the trash (paying costs)', () => {
  for (const kind of ['conquer', 'hold']) {
    const { s, A } = rig('last_rites'); const v = U.put(s, A, 'mystic_poro', 'trash'); s.players[A].pool.energy = 10; for (const d of ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order']) s.players[A].pool.power[d] = 3;
    I.fire(s, { type: kind, player: A, bf: 'bf0' }); go(s, (dd) => (dd.kind === 'targets' && (dd.candidates || []).indexOf(v.id) >= 0 ? { type: 'choose', ids: [v.id] } : (dd.key === '_to' ? { type: 'option', index: dd.options.indexOf('Base') } : null)));
    assert(v.zone === 'base', kind + ': unit played from trash, zone=' + v.zone);
  }
});
test('Recurve Bow: attack/defend deals 2 to an enemy unit here', () => {
  for (const kind of ['attack', 'defend']) {
    const { s, A, B, u } = rig('recurve_bow'); const e = U.put(s, B, BIG, 'bf0'); fire(s, { type: kind, player: A, cardId: u.id, bf: 'bf0' });
    assert(e.damage === 2, kind + ': enemy took 2: ' + e.damage);
  }
  const t = rig('recurve_bow', { noAttach: true }); const e = U.put(t.s, t.B, BIG, 'bf0'); fire(t.s, { type: 'attack', player: t.A, cardId: t.u.id, bf: 'bf0' }); assert(e.damage === 0, 'unattached no damage');
});
test('Forgefire Cape: attack deals 2 to ALL enemy units here, not friends/elsewhere', () => {
  const { s, A, B, u } = rig('forgefire_cape'); const e1 = U.put(s, B, BIG, 'bf0'), e2 = U.put(s, B, BIG, 'bf0'), e3 = U.put(s, B, BIG, 'bf1'), f = U.put(s, A, BIG, 'bf0');
  fire(s, { type: 'attack', player: A, cardId: u.id, bf: 'bf0' }); assert(e1.damage === 2 && e2.damage === 2, 'both here'); assert(e3.damage === 0 && f.damage === 0, 'others unharmed');
});
test('Eye of the Herald: move plays a 1 Recruit token at the destination', () => {
  const { s, A, u } = rig('eye_of_the_herald'); U.put(s, A, 'mystic_poro', 'bf1'); s.battlefields[1].controller = A; const n = () => s.battlefields[1].units.filter(c => c.defId === 'recruit').length;
  IE.moveUnit(s, u, 'bf1', {}); go(s); assert(n() === 1, 'recruit at bf1: ' + n());
  const t = rig('eye_of_the_herald', { noAttach: true }); U.put(t.s, t.A, 'mystic_poro', 'bf1'); t.s.battlefields[1].controller = t.A; IE.moveUnit(t.s, t.u, 'bf1', {}); go(t.s); assert(t.s.battlefields[1].units.filter(c => c.defId === 'recruit').length === 0, 'unattached none');
});
test("Rabadon's Deathcrown: my spells/abilities deal +3 Bonus Damage while attached", () => {
  const { s, A, B, g, u } = rig('rabadons_deathcrown'); const e = U.put(s, B, 'mystic_poro', 'bf0'); const o = { controller: A, kind: 'spell', source: null };
  const d = IE.dealDamage(s, e, 1, o); assert(e.damage === 4, 'spell 1+3: ' + e.damage);
  const e2 = U.put(s, B, 'mystic_poro', 'bf0'); IE.dealDamage(s, e2, 1, { controller: 1 - A, kind: 'spell' }); assert(e2.damage === 1, 'opponent spell no bonus');
  const e3 = U.put(s, B, 'mystic_poro', 'bf0'); IE.dealDamage(s, e3, 2, { controller: A, kind: 'combat' }); assert(e3.damage === 2, 'combat no bonus');
  IE.detach(s, g); const e4 = U.put(s, B, 'mystic_poro', 'bf0'); IE.dealDamage(s, e4, 1, o); assert(e4.damage === 1, 'detached: no bonus');
});
test('Skyfall of Areion: unit hold effects also trigger on conquer and vice versa', () => {
  // Evelynn-like unit with a hold trigger: use a unit whose text has a "When I hold" trigger and one with "When I conquer"
  const hu = Object.keys(defs).find(k => defs[k].type === 'unit' && defs[k].triggers && defs[k].triggers.length === 1 && defs[k].triggers[0].on === 'hold' && defs[k].triggers[0].who === 'self' && !defs[k].triggers[0].condition && !defs[k].triggers[0].targets && /When I hold/.test(defs[k].text) && !/conquer/i.test(defs[k].text));
  assert(hu, 'found a hold-only unit');
  const { s, A } = setup(); const u = U.put(s, A, hu, 'bf0'); const g = U.put(s, A, 'skyfall_of_areion', 'base'); I.run(s);
  const count = () => s.chain.length + s.pendingTriggers.length;
  I.fire(s, { type: 'conquer', player: A, bf: 'bf0' }); const n0 = count(); assert(n0 === 0, 'before attach conquer does not trigger hold text');
  s.pendingTriggers.length = 0; IE.attach(s, g, u); I.run(s);
  I.fire(s, { type: 'conquer', player: A, bf: 'bf0' }); assert(s.pendingTriggers.some(p => p.srcId === u.id), 'attached: hold effect fires on conquer');
  s.pendingTriggers.length = 0; I.fire(s, { type: 'hold', player: A, bf: 'bf0' }); assert(s.pendingTriggers.some(p => p.srcId === u.id), 'still fires on hold');
  const cu = Object.keys(defs).find(k => defs[k].type === 'unit' && defs[k].triggers && defs[k].triggers.length === 1 && defs[k].triggers[0].on === 'conquer' && defs[k].triggers[0].who === 'self' && !defs[k].triggers[0].condition && /When I conquer/.test(defs[k].text) && !/hold/i.test(defs[k].text));
  if (cu) { const c2 = U.put(s, A, cu, 'bf0'); const g2 = U.put(s, A, 'skyfall_of_areion', 'base'); IE.attach(s, g2, c2); s.pendingTriggers.length = 0; I.fire(s, { type: 'hold', player: A, bf: 'bf0' }); assert(s.pendingTriggers.some(p => p.srcId === c2.id), 'conquer effect fires on hold'); }
});
test('Blighted Battleaxe: end of turn without conquering unattaches and deals 4; conquering prevents it', () => {
  const { s, A, u, g } = rig('blighted_battleaxe'); u.damage = 0; 
  fire(s, { type: 'endOfTurn', player: A }); assert(!g.attachedTo, 'unattached'); assert(u.damage === 4 || u.zone === 'trash', 'unit took 4 (' + u.damage + ')');
  const t = rig('blighted_battleaxe'); conquer(t.s, t.A); fire(t.s, { type: 'endOfTurn', player: t.A }); assert(t.g.attachedTo === t.u.id && t.u.damage === 0, 'conquered: stays attached');
});
test('Hextech Gauntlets: conquer with 3+ excess damage draws 1', () => {
  const { s, A } = rig('hextech_gauntlets'); const h = s.players[A].hand.length; conquer(s, A, { excess: 2 }); assert(s.players[A].hand.length === h, '2 excess: no draw');
  conquer(s, A, { excess: 3 }); assert(s.players[A].hand.length === h + 1, '3 excess: draw');
});
test("Jagged Cutlass: can't be moved by enemy effects, but own moves work", () => {
  const { s, A, B, u } = rig('jagged_cutlass'); assert(!IE.moveUnit(s, u, 'bf1', { by: B }), 'enemy effect blocked'); assert(u.zone === 'bf0', 'stayed');
  assert(IE.moveUnit(s, u, 'bf1', { by: A }), 'own effect ok');
  const t = rig('jagged_cutlass', { noAttach: true }); assert(IE.moveUnit(t.s, t.u, 'bf1', { by: t.B }), 'unattached: enemy can move');
});
test('Hand Hammer: +2 Might at a battlefield with exactly one other friendly unit', () => {
  const { s, A, B, u } = rig('hand_hammer'); const m0 = E.getMight(s, u); U.put(s, B, 'mystic_poro', 'bf0'); assert(E.getMight(s, u) === m0, 'enemy does not count');
  const f = U.put(s, A, 'mystic_poro', 'bf0'); assert(E.getMight(s, u) === m0 + 2, 'exactly one other'); U.put(s, A, 'mystic_poro', 'bf0'); assert(E.getMight(s, u) === m0, 'two others: no bonus');
});
test('Pendulum Blade: moving to a battlefield gives +2 Might this turn (not to base)', () => {
  const { s, A, u } = rig('pendulum_blade'); U.put(s, A, 'mystic_poro', 'bf1'); s.battlefields[1].controller = A; const m0 = E.getMight(s, u); IE.moveUnit(s, u, 'bf1', {}); go(s); assert(E.getMight(s, u) === m0 + 2, '+2: ' + (E.getMight(s, u) - m0));
  const t = rig('pendulum_blade'); const q = E.getMight(t.s, t.u); IE.moveUnit(t.s, t.u, 'base', {}); go(t.s); assert(E.getMight(t.s, t.u) === q, 'base: none');
});
test('Sacred Shears: Deathknell draws 1', () => {
  const { s, A, u } = rig('sacred_shears'); const h = s.players[A].hand.length; IE.kill ? IE.kill(s, u) : I.killUnit(s, u); go(s); assert(s.players[A].hand.length === h + 1, 'drew');
});
test('Brutalizer: +2 additional Might only on the turn it was attached', () => {
  const { s, u, g } = rig('brutalizer'); const base = defs.mystic_poro.might + 1; assert(E.getMight(s, u) === base + 2, 'attached this turn: ' + E.getMight(s, u)); s.turn += 1; assert(E.getMight(s, u) === base, 'later turn');
});
test("Warmog's Armor: conquer buffs the unit", () => {
  const { s, A, u } = rig('warmogs_armor'); assert(!u.buffed, 'no buff yet'); conquer(s, A); assert(u.buffed, 'buffed');
});
test('World Atlas: hold plays two exhausted Gold', () => {
  const { s, A } = rig('world_atlas'); const n0 = s.players[A].base.filter(c => c.defId === 'gold').length; hold(s, A); assert(s.players[A].base.filter(c => c.defId === 'gold').length === n0 + 2, 'two gold');
});
test("Hunter's Machete: Hunt (gain XP on conquer)", () => {
  const { s, A, u } = rig('hunters_machete'); assert(E.hasKeyword(s, u, 'Hunt'), 'has Hunt'); const x0 = s.players[A].xp || 0; conquer(s, A); assert((s.players[A].xp || 0) === x0 + 1, 'xp');
});
test('Soul Sword: +1 additional Might at Level 3', () => {
  const { s, A, u } = rig('soul_sword'); const m0 = E.getMight(s, u); s.players[A].xp = 3; assert(E.getMight(s, u) === m0 + 1, 'level 3'); s.players[A].xp = 2; assert(E.getMight(s, u) === m0, 'below level');
});
let fails = 0; for (const [n, f] of tests) { try { f(); console.log('ok   ' + n); } catch (e) { fails++; console.log('FAIL ' + n + ': ' + e.message); } }
console.log(fails ? fails + ' FAILED' : 'all ' + tests.length + ' passed'); process.exit(fails ? 1 : 0);
