// Smoke test for tools/cardprobe.js: a unit, a spell, a gear, a legend and a battlefield probe without throws/invariant violations.
const { probe } = require('../tools/cardprobe');
const RB = require('./load');
let bad = 0;
for (const id of ['blazing_scorcher', 'hextech_ray', 'mistfall', 'legend_ahri', 'bf_altar']) {
  const r = probe(RB.Cards.defs[id], { quiet: true });
  const p = r.problems.filter(x => x.kind === 'throw' || x.kind === 'invariant');
  if (p.length) { bad++; console.log('FAIL ' + id + ': ' + p[0].kind + ' ' + p[0].msg.slice(0, 200)); } else console.log('ok ' + id);
}
process.exit(bad ? 1 : 0);
