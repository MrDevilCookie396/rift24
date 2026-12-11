// Starhound (unl-167): Spielen holt Bird/Cat/Dog/Poro aus dem Trash auf die Hand (auch per Tag-Mod); tools/unimplemented.js findet keine nicht implementierte Karte mehr
const U = require('./rules.util'); const { E, I, RB, assert } = U; const cp = require('child_process');
const s = U.newGame(5), A = s.active, pl = s.players[A]; pl.pool.energy = 10; for (const d of ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order']) pl.pool.power[d] = 3;
const poro = U.put(s, A, 'mystic_poro', 'trash'), other = U.put(s, A, 'nocturne_horrifying', 'trash'), tagged = U.put(s, A, 'ravenbloom_student', 'trash'); I.E.addMod(tagged, { tag: 'Cat', until: 'permanent' });
const h = U.put(s, A, 'starhound', 'hand');
assert(U.act(s, A, E.legalActions(s, A).find(a => a.type === 'play' && a.cardId === h.id)).ok, 'play Starhound');
for (let i = 0; i < 20 && (s.chain.length || (s.decision && s.decision.kind !== 'main')); i++) { const d = s.decision; if (!d) { I.run(s); continue; } const la = E.legalActions(s, d.player); { const a = d.kind === 'targets' ? { type: 'choose', ids: [d.candidates[0]] } : (d.kind === 'priority' && la.find(x => x.type === 'pass')) || la[0], r = U.act(s, d.player, a); assert(r.ok, 'step ' + d.kind + ' ' + JSON.stringify(a) + ' ' + r.error); }; }
assert(poro.zone === 'hand' && other.zone === 'trash', 'Poro returned, non-tagged card stays (poro in ' + poro.zone + ')');
const out = cp.execFileSync('node', [require('path').join(__dirname, '../tools/unimplemented.js')], { encoding: 'utf8' });
assert(/^0 cards/m.test(out), 'unimplemented.js reports cards:\n' + out);
console.log('missing ok');
