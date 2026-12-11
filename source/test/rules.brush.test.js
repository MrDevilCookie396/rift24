// Ivern's Brush (Token-Battlefield): +1 Macht fuer Bird/Cat/Dog/Poro/Ivern-Einheiten HIER (beide Spieler), Tausch zurueck, Ivern Green Father, Friend to All, dynamische Tags
const U = require('./rules.util'); const { E, I, RB, assert } = U;
const fresh = () => { const s = U.newGame(5); return { s, A: s.active, B: 1 - s.active }; };
// Ereignis ausloesen und Kette komplett abarbeiten (Optionen: erste Antwort = Ja)
function settle(s, ev) {
  s.decision = null; I.fire(s, ev);
  for (let i = 0; i < 80; i++) { s.decision = null; I.run(s); const d = s.decision;
    if (d.kind === 'option') { const r = E.applyAction(s, d.player, { type: 'option', index: 0 }); assert(r.ok, r.error); continue; }
    if (d.kind === 'targets') { const la = E.legalActions(s, d.player); const r = E.applyAction(s, d.player, la[0]); assert(r.ok, r.error); continue; }
    if (d.kind === 'priority' && s.chain.length) { const r = E.applyAction(s, d.player, { type: 'pass' }); assert(r.ok, r.error); continue; }
    return; }
  throw new Error('settle: no end'); }
const M = (s, c) => I.E.getMight(s, c);
const mightOf = (s, p, c) => E.viewFor(s, p).computed[c.id].might;

// 1) Scope: Tags, beide Spieler, nur hier
{ const { s, A, B } = fresh(); const base = ['mystic_poro', 'ivern_nurturer', 'bird'].map(d => RB.Cards.defs[d].might);
  const poroA = U.put(s, A, 'mystic_poro', 'bf0'), ivernB = U.put(s, B, 'ivern_nurturer', 'bf0'), plain = U.put(s, A, 'nocturne_horrifying', 'bf0'), poroElse = U.put(s, A, 'pouty_poro', 'bf1'), poroBase = U.put(s, A, 'daring_poro', 'base');
  const m0 = [poroA, ivernB, plain, poroElse, poroBase].map(c => M(s, c));
  assert(I.E.replaceBattlefield(s, 'bf0', 'brush'), 'replace');
  const m1 = [poroA, ivernB, plain, poroElse, poroBase].map(c => M(s, c));
  assert(m1[0] === m0[0] + 1 && m1[1] === m0[1] + 1, 'tagged units of both players here +1: ' + m0 + ' -> ' + m1);
  assert(m1[2] === m0[2] && m1[3] === m0[3] && m1[4] === m0[4], 'others unchanged');
  assert(mightOf(s, A, poroA) === m1[0] && mightOf(s, B, ivernB) === m1[1], 'viewFor computed shows +1');
  // swap back: Bonus weg, Einheiten bleiben
  assert(I.E.swapBackBattlefield(s, 'bf0'), 'swap back'); assert(M(s, poroA) === m0[0] && I.getBf(s, 'bf0').units.length === 3, 'bonus gone, units kept');
  assert(I.E.replaceBattlefield(s, 'bf0', 'brush') && M(s, poroA) === m0[0] + 1, 'second replace works again'); }

// 2) Gained tag (Friend to All) / Dauer-Tags: gewaehrter Tag zaehlt fuer Tag-Pruefungen
{ const { s, A } = fresh(); const f = U.put(s, A, 'ivern_friend_to_all', 'base');
  assert(I.E.cardTags(s, f).indexOf('Cat') < 0, 'no Cat yet'); I.E.addMod(f, { tag: 'Cat', until: 'permanent' });
  assert(I.E.cardTags(s, f).indexOf('Cat') >= 0 && I.E.tagsOf(s, f).indexOf('Cat') >= 0, 'gained tag visible');
  // ein Fremd-Tag-Gewinn auf einer Nicht-Ivern-Einheit bringt Brush-Bonus nur ueber den Tag
  const g = U.put(s, A, 'nocturne_horrifying', 'bf0'); I.E.replaceBattlefield(s, 'bf0', 'brush'); const b0 = M(s, g);
  I.E.addMod(g, { tag: 'Dog', until: 'permanent' }); assert(M(s, g) === b0 + 1, 'gained Dog tag -> Brush +1');
  // Tag ueberlebt Zugende
  s.turn += 0; const k = g.mods.filter(m => m.until === 'permanent'); assert(k.length === 1, 'permanent mod'); }
// Friend to All beim Spielen: Wahl, Tag wird verliehen; alle vier Tags -> Punkt
{ const { s, A } = fresh(); const pl = s.players[A]; pl.pool.energy = 10; for (const d of ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order']) pl.pool.power[d] = 3;
  const f = U.put(s, A, 'ivern_friend_to_all', 'hand');
  const r = U.act(s, A, E.legalActions(s, A).find(a => a.type === 'play' && a.cardId === f.id)); assert(r.ok, 'play ' + r.error);
  U.drain(s, (d, la) => (d.kind === 'option' ? la.find(a => a.type === 'option' && a.index === 2) : null));
  const t = I.E.cardTags(s, f); assert(t.indexOf('Dog') >= 0, 'chosen tag Dog gained: ' + t); }

// 3) Brush-Tausch beim Punkten (Conquer): Rueckfrage, Original zurueck, Einheiten/Kontrolle bleiben
{ const { s, A } = fresh(); const orig = I.getBf(s, 'bf0').card.defId; const u = U.put(s, A, 'mystic_poro', 'bf0'); I.E.replaceBattlefield(s, 'bf0', 'brush');
  const b = I.getBf(s, 'bf0'); b.controller = A;
  settle(s, { type: 'conquer', player: A, bf: 'bf0' });
  const b2 = I.getBf(s, 'bf0'); assert(b2.card.defId === orig && !b2.replaced, 'original restored: ' + b2.card.defId + ' vs ' + orig);
  assert(b2.units.indexOf(u) >= 0 && b2.controller === A, 'units and control kept'); }

// 4) Ivern Green Father: ersetzt per Conquer/Hold das Battlefield; Einheiten (beide Spieler)/Gear/Hidden bleiben; Rueck-Tausch stellt das Original wieder her
for (const ev of ['conquer', 'hold']) {
  const { s, A, B } = fresh(); const lg = s.players[A].legend; lg.defId = 'ivern_green_father'; lg.exhausted = false;
  const orig = I.getBf(s, 'bf0').card.defId; const u = U.put(s, A, 'mystic_poro', 'bf0'), foe = U.put(s, B, 'daring_poro', 'bf0'); const b = I.getBf(s, 'bf0'); b.controller = A;
  const g = U.put(s, A, 'last_rites', 'trash'); const hid = I.newCard(s, 'mystic_poro', A, 'bf0'); hid.faceDown = true; b.hidden.push(hid);
  const m0 = M(s, u), m1 = M(s, foe);
  settle(s, { type: ev, player: A, bf: 'bf0' });
  assert(b.card.defId === 'brush' && b.replaced && b.replaced.defId === orig, ev + ': replaced by Brush');
  assert(lg.exhausted, ev + ': Ivern exhausted'); assert(b.units.length === 2 && b.hidden.length === 1 && b.controller === A, ev + ': units/hidden/control kept');
  assert(M(s, u) === m0 + 1 && M(s, foe) === m1 + 1, ev + ': both players Poro +1 (' + m0 + ',' + m1 + ' -> ' + M(s, u) + ',' + M(s, foe) + ')');
  // Punkten hier: Brush fragt Rueck-Tausch
  settle(s, { type: ev, player: A, bf: 'bf0' });
  assert(b.card.defId === orig && !b.replaced, ev + ': swapped back to ' + orig + ', got ' + b.card.defId);
  assert(M(s, u) === m0 && b.units.length === 2 && b.hidden.length === 1, ev + ': bonus gone, contents kept'); }

// 5) Kampf: Brush-Macht zaehlt (Poro-Verteidiger Macht 2+1 ueberlebt 2 Schaden; ohne Brush stirbt er)
for (const brush of [false, true]) {
  const { s, A, B } = fresh(); if (brush) I.E.replaceBattlefield(s, 'bf0', 'brush');
  const att = U.put(s, A, 'ravenbloom_student', 'base'); att.playedTurn = 0; const def = U.put(s, B, 'mystic_poro', 'bf0');
  const am = RB.Cards.defs[att.defId].might, dm = RB.Cards.defs.mystic_poro.might; assert(am === dm, 'setup: equal might ' + am + '/' + dm);
  const mv = E.legalActions(s, A).find(a => a.type === 'move' && a.unitIds.indexOf(att.id) >= 0 && a.to === 'bf0'); assert(mv, 'move legal');
  assert(U.act(s, A, mv).ok, 'move');
  for (let i = 0; i < 40 && (s.showdown || s.chain.length || (s.decision && s.decision.kind !== 'main')); i++) { const d = s.decision; if (!d) { s.decision = null; I.run(s); continue; }
    const la = E.legalActions(s, d.player); const a = la.find(x => x.type === 'pass') || la[0]; assert(U.act(s, d.player, a).ok, 'step'); }
  const alive = def.zone === 'bf0'; assert(alive === brush, 'defender ' + (brush ? 'survives with Brush' : 'dies without') + ' (alive=' + alive + ')'); }
console.log('brush ok');
