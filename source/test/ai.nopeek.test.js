// "Kein Spicken": die KI entscheidet gleich, egal was in den verdeckten Zonen liegt (bei gleicher sichtbarer Information).
// node test/ai.nopeek.test.js [games=4]   - zwei getrennte KI-Instanzen: A sieht den echten Zustand, B eine Variante mit
// anderen Gegnerkarten (Hand/Deck/verdeckt), anderer Deckreihenfolge und anderem Zufallsgenerator.
const fs = require('fs'), path = require('path');
const RB = require('./load'), E = RB.Engine, D = RB.Cards.defs;
function instance() { const root = { RB: Object.create(RB) }; new Function('globalThis', fs.readFileSync(path.join(__dirname, '../src/ai.js'), 'utf8'))(root); return root.RB.AI; }
const A = RB.AI, B = instance(), N = +(process.argv[2] || 4);
const names = Object.values(RB.Cards.decks).filter(d => d.group === 'Meta').map(d => d.id);
const all = Object.keys(D).sort().filter(id => ['unit', 'spell', 'gear'].indexOf(D[id].type) >= 0 && !D[id].token);
const hiddenDefs = all.filter(id => D[id].keywords && D[id].keywords.Hidden);
let r = 99; const rnd = n => { r = (r * 1103515245 + 12345) & 0x7fffffff; return (r >> 16) % n; };
function variant(s, p) {
  const v = JSON.parse(JSON.stringify(s)); let changed = 0;
  const d = v.decision, known = new Set((d && d.cards || []).map(c => c.id));
  v.rng = (v.rng + 12345) | 0;
  for (let q = 0; q < v.players.length; q++) {
    const pl = v.players[q];
    if (q === p) { const z = pl.deck.filter(c => !known.has(c.id)), ids = z.map(c => c.defId).reverse(); z.forEach((c, i) => { c.defId = ids[i]; }); continue; }
    if (v.players.length === 4 && q % 2 === p % 2 && pl.shareHand) continue;
    for (const c of pl.hand.concat(pl.deck)) if (!known.has(c.id)) { c.defId = all[rnd(all.length)]; changed++; }
    for (const b of v.battlefields) for (const h of (b.hidden || [])) if (h.owner === q && !(pl.mods || []).some(() => false)) { if (!(v.players[p].mods || []).some(m => m.type === 'seeFacedown')) { h.defId = hiddenDefs[rnd(hiddenDefs.length)]; changed++; } }
  }
  return v;
}
let n = 0, diff = 0, facedown = 0;
for (let g = 0; g < N; g++) {
  const team = g % 4 === 3;
  let ids = team ? [names[g % 12], names[(g + 1) % 12], names[(g + 2) % 12], names[(g + 3) % 12]] : [names[(g * 5 + 5) % 12], names[(g * 5 + 6) % 12]];
  for (const level of ['leicht', 'normal', 'schwer', 'expert']) {
    for (const X of [A, B]) { X.seed(7 + g); X.limits = { ms: Infinity, nodes: level === 'schwer' ? 600 : level === 'expert' ? 400 : null }; }
    const s = E.createGame({ seed: 500 + g, quickStart: true, skipValidation: true, players: ids.map(i => ({ deckId: i })) });
    for (let i = 0; i < 500 && s.phase !== 'gameover' && s.turn <= 14; i++) {
      const p = s.decision.player;
      const hid = s.battlefields.some(b => (b.hidden || []).some(h => h.owner !== p)); if (hid) facedown++;
      const a = A.chooseAction(s, p, level), b = B.chooseAction(variant(s, p), p, level); n++;
      if (JSON.stringify(a) !== JSON.stringify(b)) { diff++; console.log('DIFF game', g, level, 'step', i, 'turn', s.turn, s.decision.kind, JSON.stringify(a), JSON.stringify(b)); break; }
      const res = E.applyAction(s, p, a); if (!res.ok) { diff++; console.log('rejected', res.error); break; }
    }
  }
}
console.log(`no-peek: ${n} decisions compared (${facedown} with an opposing facedown card on board), ${diff} differences`); process.exit(diff ? 1 : 0);
