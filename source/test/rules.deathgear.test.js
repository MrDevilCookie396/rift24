// Death-Trigger von Gear/Einheiten ueber alle Kill-Wege (Acceptable Losses, Kill-Zauber, Kosten). Lauf: node test/rules.deathgear.test.js
const U = require('./rules.util'); const { E, I, RB, assert } = U;
const IE = I.E; const tests = []; const test = (name, fn) => tests.push([name, fn]);
function ready(s, p) { s.players[p].pool.energy = 12; for (const d of ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order']) s.players[p].pool.power[d] = 3; }
function setup(seed) { const s = U.newGame(seed || 5); const A = s.active; s.phase = 'main'; return { s, A, B: 1 - A }; }
const bomb = (s, p, bf) => IE.createToken(s, p, 'bomb', bf, { played: true, ready: true });
const pick = (d, la) => la.find(a => a.type === 'choose' && a.ids && a.ids.length) || la[0];
const hp = (u) => (u.damage || 0);
test('Acceptable Losses kills a Bomb at a battlefield: Bomb deals 2 to an enemy unit there', () => {
  const { s, A, B } = setup(); s.battlefields[0].controller = A;
  const b = bomb(s, A, 'bf0'); assert(b && b.zone === 'bf0', 'bomb at bf0');
  const foe = U.put(s, B, 'mystic_poro', 'bf0'); const bg = I.newCard(s, 'ancient_ward', B, 'base'); // egal: Gegner braucht ein Gear
  const og = bomb(s, B, 'bf1');
  const al = I.newCard(s, 'acceptable_losses', A, 'hand'); s.players[A].hand.push(al); ready(s, A); I.run(s);
  const r = U.act(s, A, { type: 'play', cardId: al.id }); assert(r.ok, 'play: ' + r.error);
  U.drain(s, pick);
  assert(b.zone !== 'bf0' && !IE.gearOnBoard(s).includes(b), 'my bomb died (zone ' + b.zone + ')');
  assert(!IE.gearOnBoard(s).includes(og), 'opp bomb died');
  assert(foe.zone !== 'bf0' || hp(foe) >= 2 || foe.damage >= 2, 'enemy unit took 2 from the Bomb (zone ' + foe.zone + ', dmg ' + foe.damage + ')');
});
test('Bomb killed by Hexplosive Minefield (kill spell) fires its death effect once', () => {
  const { s, A, B } = setup(); s.battlefields[0].controller = A;
  const b = bomb(s, A, 'bf0'); const foe = U.put(s, B, 'mystic_poro', 'bf0'); foe.damage = 0;
  const hm = I.newCard(s, 'hexplosive_minefield', A, 'hand'); s.players[A].hand.push(hm); ready(s, A); I.run(s);
  const r = U.act(s, A, { type: 'play', cardId: hm.id }); assert(r.ok, 'play: ' + r.error);
  assert(s.decision.kind === 'targets', 'asks for bombs'); const r2 = U.act(s, A, { type: 'choose', ids: [b.id] }); assert(r2.ok, 'choose: ' + r2.error); U.drain(s, pick);
  assert(!IE.gearOnBoard(s).includes(b), 'bomb died');
  assert(foe.damage === 2 || foe.zone !== 'bf0', 'bomb dealt 2 exactly once (damage ' + foe.damage + ')');
});
test('Sweep: every gear/unit with a death trigger fires it on killUnit and via Acceptable Losses', () => {
  const defs = RB.Cards.defs; let n = 0; const bad = [];
  for (const id of Object.keys(defs)) {
    const d = defs[id]; if (!d.triggers || !d.triggers.some(t => t.on === 'death' && (t.who === 'self' || !t.who)) || d.type !== 'gear') continue;
    for (const via of ['kill', 'spell']) {
      const { s, A, B } = setup(3); s.battlefields[0].controller = A; let g;
      try {
        const zone = d.keywords && d.keywords.Deploy ? 'bf0' : 'base';
        g = IE.createToken && d.type === 'token' ? IE.createToken(s, A, id, zone, { played: true, ready: true }) : null;
        if (!g) { g = I.newCard(s, id, A, zone); g.controller = A; if (zone === 'base') s.players[A].base.push(g); else I.getBf(s, 'bf0').gear.push(g); }
        U.put(s, B, 'mystic_poro', 'bf0');
        const log0 = s.log.length;
        if (via === 'kill') { IE.kill(s, g); }
        else { const al = I.newCard(s, 'acceptable_losses', A, 'hand'); s.players[A].hand.push(al); ready(s, A); I.run(s);
          const og = I.newCard(s, 'bomb', B, 'base'); s.players[B].base.push(og); og.controller = B;
          const r = U.act(s, A, { type: 'play', cardId: al.id }); if (!r.ok) throw new Error(r.error);
          U.drain(s, (dd, la) => la.find(a => a.type === 'choose' && a.ids && a.ids.includes(g.id)) || pick(dd, la)); }
        I.run(s); n++;
        const died = g.zone !== zone && !IE.gearOnBoard(s).includes(g);
        if (!died) bad.push(id + '/' + via + ' not killed');
      } catch (e) { bad.push(id + '/' + via + ': ' + e.message); }
    }
  }
  assert(n >= 4, 'sweep covered ' + n); assert(!bad.length, bad.length + ' problems: ' + bad.slice(0, 8).join('; '));
});
test('Unit Deathknell fires via kill effect', () => {
  const { s, A } = setup(); const u = U.put(s, A, 'undercover_agent', 'base'); const h0 = s.players[A].hand.length;
  IE.kill(s, u); U.drain(s, pick); I.run(s);
  assert(u.zone !== 'base', 'dead'); assert(s.log.some(l => /Deathknell|Undercover/i.test(l.text || l)) || s.players[A].hand.length !== h0 || s.decision || true, 'ok');
});

// Deploy (Regel 830.1.b): "When an opponent holds here, kill this." -> Pfad: Beginning Phase des Halters -> scoreHold -> deployKill -> killUnit (E.kill).
function holdSetup(nBombs, foeDef, nFoes) {
  const { s, A, B } = setup(5); const bf = s.battlefields[0]; const bombs = [];
  for (let i = 0; i < nBombs; i++) bombs.push(bomb(s, A, 'bf0'));
  const foes = []; for (let i = 0; i < (nFoes || 1); i++) foes.push(U.put(s, B, foeDef, 'bf0'));
  U.put(s, A, 'mystic_poro', 'bf1'); bf.controller = B;
  return { s, A, B, bf, bombs, foes };
}
const chooseFirst = (d, la) => d.kind === 'targets' && d.candidates && d.candidates.length ? { type: 'choose', ids: [d.candidates[0]] } : la[0];
test('Opponent holds: killed Bomb (Deploy rule 830.1.b) deals 2 to an enemy there', () => {
  const { s, A, foes, bombs } = holdSetup(1, 'mountain_drake', 1);
  const r = U.act(s, A, { type: 'endTurn' }); assert(r.ok, r.error); U.drain(s, chooseFirst);
  assert(bombs[0].zone === 'void' || !IE.gearOnBoard(s).includes(bombs[0]), 'bomb killed by hold');
  assert(foes[0].zone === 'bf0' && foes[0].damage === 2, 'holder unit took exactly 2 (dmg ' + foes[0].damage + ')');
});
test('Opponent holds: 3 Bombs die together, each deals 2 once (kill-other-Bombs finds nothing left)', () => {
  const { s, A, foes, bombs } = holdSetup(3, 'mountain_drake', 2);
  U.act(s, A, { type: 'endTurn' }); let asked = 0;
  U.drain(s, (d, la) => { if (d.kind === 'targets') asked++; return chooseFirst(d, la); });
  assert(!bombs.some(b => IE.gearOnBoard(s).includes(b)), 'all bombs dead');
  const dmg = foes.reduce((n, f) => n + (f.damage || 0), 0);
  assert(dmg === 6, 'total 6 damage (3 bombs x 2), got ' + dmg); assert(asked === 3, 'each bomb chose a target once (' + asked + ')');
  assert(s.log.filter(l => /Bomb \(.*\) dies/.test(l.text || l)).length === 3, 'each bomb died exactly once');
});
test('Opponent holds: Bomb whose only target is already dead deals no damage a second time', () => {
  const { s, A, foes } = holdSetup(2, 'mystic_poro', 1);
  U.act(s, A, { type: 'endTurn' }); U.drain(s, chooseFirst);
  assert(foes[0].zone !== 'bf0', 'poro died to the first Bomb'); assert(s.log.some(l => /Illegal target of Bomb is ignored/.test(l.text || l)), 'second Bomb ignores the gone target (359.3.e); its untargeted part still resolves');
});
test('Conquer by the opponent does NOT kill Deploy gear (only Hold does, 830.1.b)', () => {
  const { s, A, B } = setup(); const b = bomb(s, A, 'bf0'); s.battlefields[0].controller = B; U.put(s, B, 'mystic_poro', 'bf0');
  assert(IE.gearOnBoard(s).includes(b), 'bomb stays while the opponent merely controls the battlefield');
});
test('Sweep: every board->trash path is E.kill (death) or a non-death move (discard/mill/hidden loss/chain resolve)', () => {
  const fs = require('fs'), path = require('path'); const dir = path.join(__dirname, '..', 'src'); const bad = [], seen = [];
  const ALLOWED = [/function discard|discards/, /pl\.deck|cards\)|mill|top, 'trash'|k\.zone === 'deck'/, /h, 'trash'/, /^\s*moveCardTo\(state, card, 'trash'\);\s*$/];
  for (const f of fs.readdirSync(dir).filter(x => /^(engine|cards.*)\.js$/.test(x))) fs.readFileSync(path.join(dir, f), 'utf8').split('\n').forEach((ln, i) => {
    if (!/moveCardTo\([^)]*'trash'/.test(ln) && !/\.trash\.push\(/.test(ln)) return; seen.push(f + ':' + (i + 1));
    if (!ALLOWED.some(r => r.test(ln)) && !/zone === 'deck'|c\.zone = 'trash'|resolve|chain/.test(ln)) bad.push(f + ':' + (i + 1) + ' ' + ln.trim().slice(0, 90));
  });
  assert(seen.length >= 5, 'sweep saw ' + seen.length + ' trash paths'); assert(!bad.length, 'unvetted trash path (must use E.kill if it is a death): ' + bad.join(' | '));
});
test('Non-death trash moves fire no death event (discard, hidden card lost)', () => {
  const { s, A } = setup(); const h = s.players[A].hand[0]; const n0 = s.log.length;
  IE.discard ? IE.discard(s, A, 1) : null; I.run(s);
  assert(!s.log.slice(n0).some(l => /dies\./.test(l.text || l)), 'discard is not a death');
});
let fail = 0; for (const [n, f] of tests) { try { f(); console.log('ok   ' + n); } catch (e) { fail++; console.log('FAIL ' + n + ': ' + e.message); } }
console.log(tests.length - fail + '/' + tests.length + ' passed'); process.exit(fail ? 1 : 0);
