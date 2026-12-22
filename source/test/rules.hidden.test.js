// Hidden-Regel (811.1.d / 355.6): aus Hidden gespielt -> alle Zielwahlen nur am Battlefield der Karte. Lauf: node test/rules.hidden.test.js
const U = require('./rules.util'); const { E, I, RB, assert } = U;
const tests = []; const test = (name, fn) => tests.push([name, fn]);
const fund = (s, p) => { s.players[p].pool.energy = 14; for (const d of ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order']) s.players[p].pool.power[d] = 4; };
const HIDDEN = Object.values(RB.Cards.defs).filter(d => d.keywords && d.keywords.Hidden).map(d => d.id);
// Ausnahmen: Karten, deren Wahl bewusst NICHT auf das Hidden-Battlefield beschraenkt ist (Grund)
const EXCEPT = {   // explizite "another/different location"-Wortlaut (Spec.anyLoc): eigene Einschraenkung hat Vorrang; hier muessen ANDERE Orte erreichbar sein
  tideturner: '"a unit you control at another location" (own restriction)',
  smoke_and_mirrors: 'second unit "at a different location" (first unit stays at the Hidden battlefield)',
  resonating_strike: '"a unit you control at a different location" (the battlefield stays restricted)',
  evelynn_entrancing: '"an enemy unit at another location"',
};
// Keine Wahl/kein Ziel: nicht eingeschraenkt (nur dokumentiert)
const NOCHOICE = { zhonyas_hourglass: 'replacement effect, no targeting', sprite_call: 'no choice', consult_the_past: 'no choice' };
function setup(defId, hidden) {
  const s = U.newGame(5), A = s.active, B = 1 - A; s.phase = 'main'; fund(s, A);
  s.battlefields[0].controller = A; s.battlefields[1].controller = B;
  const mine0 = U.put(s, A, 'mystic_poro', 'bf0');
  U.put(s, B, 'sprite_poro' in RB.Cards.defs ? 'sprite_poro' : 'mystic_poro', 'bf0');
  U.put(s, A, 'mystic_poro', 'bf0'); U.put(s, B, 'mystic_poro', 'bf0'); U.put(s, A, 'mystic_poro', 'bf1'); U.put(s, B, 'mystic_poro', 'bf1');
  U.put(s, A, 'mystic_poro', 'base'); U.put(s, B, 'mystic_poro', 'base');
  s.turn = Math.max(s.turn, 3);
  let c;
  if (hidden) { c = I.newCard(s, defId, A, 'hidden'); c.controller = A; c.hiddenAt = 'bf0'; c.hiddenTurn = 0; s.battlefields[0].hidden = (s.battlefields[0].hidden || []).concat([c]); }
  else { c = U.put(s, A, defId, 'hand'); }
  I.run(s); return { s, A, B, c };
}
const locOf = (s, id) => { const t = I.getCard(s, id); if (!t) return String(id); return t.zone === 'hidden' ? t.hiddenAt : (t.attachedTo ? (I.getCard(s, t.attachedTo) || t).zone : t.zone); };
// Spielt die Karte und beantwortet alle Fragen; sammelt Orte aller angebotenen Kandidaten. pick: 'first'|'last'
const id2 = d => d.kind + ':' + d.player;
function run(defId, hidden, pick) {
  const { s, A, c } = setup(defId, hidden); const locs = new Set(); let played = false, err = null, offered = false;
  const pa = E.legalActions(s, A).filter(a => a.type === 'play' && a.cardId === c.id);
  offered = pa.length > 0; if (!offered) return { offered, locs, played };
  const r = E.applyAction(s, A, pa[pick === 'last' ? pa.length - 1 : 0]); if (!r.ok) return { offered, locs, played, err: r.error };
  for (let i = 0; i < 80; i++) {
    const d = s.decision; if (!d) break; if (d.kind === 'main' && !s.chain.length) break;
    const la = E.legalActions(s, d.player);
    if (d.player !== A || d.kind === 'priority') { const ps = la.find(x => x.type === 'pass'); const rp = E.applyAction(s, d.player, ps || la[0]); if (!rp.ok) { err = rp.error; break; } continue; }
    if (process.env.DBG) console.log(id2(d), JSON.stringify(d).slice(0, 300));
    if (d.kind === 'targets' && d.candidates) for (const id of d.candidates) locs.add(locOf(s, id));
    if (d.kind === 'option' && d.values && !(d.key === '_to' && d.forCard !== c.id)) for (const v of d.values) if (v === 'base' || /^bf\d/.test(v)) locs.add(v);
    let a = la[0];
    if (pick === 'last') { const ch = la.filter(x => x.type === 'choose' || x.type === 'option'); if (ch.length) a = ch[ch.length - 1]; }
    if (d.kind === 'targets' && d.candidates && d.candidates.length) { const ids = d.candidates; const idsPick = pick === 'last' ? ids.slice(-Math.max(d.min || 1, 1)) : ids.slice(0, Math.max(d.min || 1, 1)); a = { type: 'choose', ids: idsPick.slice(0, d.max || idsPick.length) }; }
    const rr = E.applyAction(s, d.player, a); if (!rr.ok) { err = rr.error; break; }
    if (I.getCard(s, c.id) && I.getCard(s, c.id).zone !== 'hidden') played = true;
  }
  return { offered, locs, played, err };
}
const okLoc = l => l === 'bf0' || !(l === 'base' || /^bf\d/.test(l));   // Karten ausserhalb des Bretts (Hand/Trash) haben keinen Ort
for (const id of HIDDEN) {
  test('Hidden scope: ' + id, () => {
    for (const pick of ['first', 'last']) {
      const h = run(id, true, pick);
      if (!h.offered) continue;   // z. B. Zauber ohne legales Ziel an diesem Ort: nicht spielbar (gewollt)
      assert(!h.err, id + ' error ' + h.err);
      const bad = [...h.locs].filter(l => !okLoc(l));
      if (EXCEPT[id]) { if (pick === 'first') assert(h.locs.size && [...h.locs].some(l => !okLoc(l)), id + ' exception must reach other locations: ' + [...h.locs]); continue; }
      assert(!bad.length, id + ' hidden play offers candidates outside bf0: ' + bad.join(','));
    }
  });
}
test('Hidden scope: normal play of the same cards still reaches other locations (text allows)', () => {
  let multi = 0, restrictedHidden = 0;
  for (const id of HIDDEN) {
    const n = run(id, false, 'first'), h = run(id, true, 'first');
    if ([...n.locs].some(l => !okLoc(l))) { multi++; if (h.offered && ![...h.locs].some(l => !okLoc(l))) restrictedHidden++; }
  }
  assert(multi >= 5, 'expected several Hidden cards to reach other locations when played normally, got ' + multi);
  assert(restrictedHidden >= 5, 'those cards are restricted when hidden, got ' + restrictedHidden);
});
test('Hidden scope: hidden spell with no legal target at its battlefield is not playable', () => {
  const { s, A, c } = setup('block', true);
  for (const u of [...s.battlefields[0].units]) { s.battlefields[0].units.splice(s.battlefields[0].units.indexOf(u), 1); }
  s.battlefields[0].controller = A; I.run(s);
  const n = run('block', false, 'first');
  assert(!E.legalActions(s, A).some(a => a.type === 'play' && a.cardId === c.id), 'Block (needs a unit) not playable from hidden with no unit at its battlefield');
  assert(n.offered, 'sanity: Block normally playable');
});
test('Hidden scope: Last Caress style nextUnitAnyBf keeps its own destination rule (unchanged)', () => {
  const { s, A, c } = setup('pakaa_cub', true); I.plMods && 0;
  assert(E.legalActions(s, A).some(a => a.type === 'play' && a.cardId === c.id), 'plain unit playable from hidden');
});
if (require.main === module) { let f = 0; for (const [n, fn] of tests) { try { fn(); console.log('ok   ' + n); } catch (e) { f++; console.log('FAIL ' + n + ' :: ' + e.message); } } console.log(f ? f + ' FAILED' : 'ALL ' + tests.length + ' PASSED'); process.exit(f ? 1 : 0); }
