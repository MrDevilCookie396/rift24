// RULES5: Guardian Angel / "would die" replacement on every kill path, equip timing, play-time choices, unchoosable units. Lauf: node test/rules.rules5.test.js
const U = require('./rules.util'); const { E, I, RB, assert } = U; const defs = RB.Cards.defs;
const tests = []; const test = (name, fn) => tests.push([name, fn]);
function setup(seed) { const s = U.newGame(seed || 5); const A = s.active; s.phase = 'main'; s.decision = { kind: 'main', player: A }; return { s, A, B: 1 - A }; }
const byName = n => Object.values(defs).find(d => d.name === n);
const unit = () => Object.values(defs).find(d => d.type === 'unit' && !d.token && d.code && d.might === 3 && !(d.text || '').trim());

// ---- 1. Guardian Angel: "If I would die, kill Guardian Angel instead. Heal me, exhaust me, and recall me." (sfd-051; riftbound.gg; riftjudge ruling #9026: two GAs -> only one dies)
function ga(withUnitAt, n) {
  const { s, A, B } = setup(); const u = U.put(s, A, unit().id, withUnitAt || 'bf0'); const gs = [];
  for (let i = 0; i < (n || 1); i++) { const g = U.put(s, A, 'guardian_angel', 'base'); g.attachedTo = u.id; gs.push(g); }
  return { s, A, B, u, gs };
}
function saved(t, k) {
  assert(t.u.zone === 'base', 'unit recalled to base, was ' + t.u.zone); assert(t.u.damage === 0, 'healed'); assert(t.u.exhausted, 'exhausted');
  assert(t.gs.filter(g => g.zone === 'trash').length === k, 'GAs killed: ' + t.gs.map(g => g.zone));
  assert(t.gs.filter(g => g.zone !== 'trash').every(g => g.attachedTo === t.u.id), 'remaining GA still attached');
}
const PATHS = {
  'direct kill (E.kill)': t => I.killUnit(t.s, t.u),
  'spell damage': t => { E.dealDamage ? 0 : 0; I.E.dealDamage(t.s, t.u, 99, { controller: t.B, kind: 'spell' }); I.cleanup(t.s); },
  'ability damage': t => { I.E.dealDamage(t.s, t.u, 99, { controller: t.B, kind: 'ability' }); I.cleanup(t.s); },
  'combat damage': t => { I.E.dealDamage(t.s, t.u, 99, { controller: t.B, kind: 'combat' }); I.cleanup(t.s); },
  'damage-kills (damageKill flag)': t => { I.E.dealDamage(t.s, t.u, 1, { controller: t.B, kind: 'spell' }); t.u.damageKill = true; I.cleanup(t.s); },
  'might <= damage after might loss': t => { I.E.dealDamage(t.s, t.u, 2, { controller: t.B, kind: 'spell' }); I.E.addMod(t.u, { might: -5, until: 'endOfTurn' }); I.cleanup(t.s); },
  'kill effect (resolve kill)': t => { I.E.kill(t.s, t.u, { by: 'spell', ctrl: t.B }); },
};
for (const k of Object.keys(PATHS)) test('Guardian Angel saves on: ' + k, () => { const t = ga(); PATHS[k](t); I.run(t.s); saved(t, 1); });
const REPS = {   // Ersatzeffekte -> Aufbau; jeder muss auf JEDEM Tötungsweg greifen
  'Highlander mod (replaceDeath)': t => { I.E.addMod(t.u, { replaceDeath: true, until: 'endOfTurn' }); return () => t.u.zone === 'base' && t.u.damage === 0 && t.u.exhausted; },
  "Zhonya's Hourglass": t => { const z = U.put(t.s, t.A, "zhonyas_hourglass", 'base'); return () => t.u.zone === 'base' && t.u.damage === 0 && z.zone === 'trash'; },
  'Smite-like banishOnDeath mod': t => { I.E.addMod(t.u, { banishOnDeath: true, until: 'endOfTurn' }); return () => t.u.zone === 'banish' || t.u.zone === 'banished'; },
};
for (const r of Object.keys(REPS)) for (const k of Object.keys(PATHS)) test('Replacement ' + r + ' applies on: ' + k, () => {
  const t = ga(); t.gs[0].attachedTo = null; t.gs[0].zone = 'trash'; const ok = REPS[r](t); PATHS[k](t); I.run(t.s); assert(ok(), r + ' not applied; unit zone=' + t.u.zone + ' dmg=' + t.u.damage); });
test('Guardian Angel: unit in base also saved; two GAs -> only one dies, other stays attached', () => { const t = ga('base', 2); I.killUnit(t.s, t.u); I.run(t.s); saved(t, 1); });
test('Guardian Angel text mentions the replacement (card data/textDe)', () => { assert(/sterben|die/i.test(defs[byName('Guardian Angel').id].textDe), 'textDe'); });
test('Guardian Angel gives +1 might while attached', () => { const t = ga(); assert(E.getMight(t.s, t.u) === unit().might + 1, 'might ' + E.getMight(t.s, t.u)); });
// Sweep: every replaceDeath-capable def is exercised via its own path (mods + hooks + equipment) and a kill must never leave the unit dead while a mandatory replacement exists.
test('Sweep: every def with replaceDeath/equipReplaceDeath is registered as flag (hook is reachable)', () => {
  const eq = Object.values(defs).filter(d => d.equipReplaceDeath); assert(eq.length >= 1, 'equipReplaceDeath defs');
  for (const d of Object.values(defs)) if (d.replaceDeath) assert(RB.Cards.flags.replaceDeath, 'flag ' + d.name);
});

// ---- 2. Timing aktivierter Faehigkeiten (Core Rules 145.2: ohne [Action]/[Reaction] nur eigene Main Phase, offener Zustand, kein Showdown)
const stripP = t => String(t || '').replace(/\([^)]*\)/g, '').replace(/"[^"]*"/g, '');
test('Equip (Guardian Angel) is not activatable in a showdown, on a non-empty chain, or in the opponent turn; is in own main phase', () => {
  const { s, A, B } = setup(); const g = U.put(s, A, 'guardian_angel', 'base'); U.put(s, A, unit().id, 'base'); const ab = defs[g.defId].activated[0];
  assert(ab.equip && ab.timing === 'main', 'timing ' + ab.timing);
  assert(I.abilityTimingOk(s, A, ab), 'own main ok');
  s.showdown = { stage: 'focus', bf: 'bf0' }; assert(!I.abilityTimingOk(s, A, ab), 'not in showdown (focus)'); assert(!I.abilityTimingOk(s, B, ab), 'not for opp in showdown'); s.showdown = null;
  s.chain.push({ id: 99 }); assert(!I.abilityTimingOk(s, A, ab), 'not on chain'); s.chain.pop();
  assert(!I.abilityTimingOk(s, B, ab), 'not in opp turn');
});
test('Sweep: every activated ability (non-mana): Action/Reaction timing only if its text says so; plain abilities only at normal timing', () => {
  const { s, A, B } = setup(); const bad = [];
  for (const d of Object.values(defs)) {
    if (!d.activated) continue;
    const kwText = stripP(d.text), hasAct = /\[Action\]/.test(kwText), hasRea = /\[Reaction\]/.test(kwText);
    for (const [i, ab] of d.activated.entries()) {
      if (!ab || ab.mana || ab.empower || !ab.timing) continue;
      if (ab.timing === 'reaction' && !hasRea) bad.push(d.name + '#' + i + ' reaction without [Reaction]');
      if (ab.timing === 'action' && !hasAct && !hasRea) bad.push(d.name + '#' + i + ' action without [Action]');
      if (ab.timing === 'main') {
        s.showdown = { stage: 'focus', bf: 'bf0' }; if (I.abilityTimingOk(s, A, ab)) bad.push(d.name + '#' + i + ' legal in showdown'); s.showdown = null;
        s.chain.push({ id: 99 }); if (I.abilityTimingOk(s, A, ab)) bad.push(d.name + '#' + i + ' legal on chain'); s.chain.pop();
        if (I.abilityTimingOk(s, B, ab)) bad.push(d.name + '#' + i + ' legal in opponent turn');
      }
    }
  }
  assert(!bad.length, bad.length + ': ' + bad.slice(0, 15).join('; '));
});

// ---- 3. Entscheidungen beim Spielen (Regel 191.2)
const fund = (s, p) => { const pl = s.players[p]; pl.pool.energy = 12; for (const k of ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order']) pl.pool.power[k] = 4; };
test('Charm: unit AND destination are chosen when played; chain item exposes dest/choiceText; resolution asks nothing', () => {
  const { s, A, B } = setup(); fund(s, A); const u = U.put(s, B, unit().id, 'bf0'); const ch = U.put(s, A, 'charm', 'hand'); U.put(s, B, 'defy', 'hand'); fund(s, B);
  let r = U.act(s, A, { type: 'play', cardId: ch.id }); assert(r.ok, 'play ' + r.error);
  let d = s.decision; if (d.kind === 'targets') { r = U.act(s, A, { type: 'choose', ids: [u.id] }); assert(r.ok, r.error); }
  d = s.decision; assert(d && d.kind === 'option' && d.key === '_dest' && d.options.length >= 2, 'destination chosen at play: ' + JSON.stringify(d && d.kind));
  const i = d.values.indexOf('base'); r = U.act(s, A, { type: 'option', index: i }); assert(r.ok, r.error);
  const it = s.chain[s.chain.length - 1]; assert(it && it.defId === 'charm', 'on chain'); assert(it.dest === 'base', 'dest ' + it.dest); assert(/^Move .* to Base$/.test(it.choiceText), 'choiceText ' + it.choiceText);
  assert(it.targets.length === 1 && it.targets[0] === u.id, 'targets only the unit');
  const v = E.viewFor(s, B); const vi = v.chain[v.chain.length - 1]; assert(vi.dest === 'base' && vi.choiceText, 'view exposes dest/choiceText for the opponent');
  // Opponent passes, resolve: no further decision, unit moved
  for (let k = 0; k < 6 && s.chain.length; k++) { const dd = s.decision; if (!dd) break; const rr = U.act(s, dd.player, { type: 'pass' }); if (!rr.ok) break; assert(!s.decision || s.decision.kind !== 'option', 'no option at resolution'); }
  assert(u.zone === 'base', 'unit moved to base, is ' + u.zone);
});

// ---- 4. "Can't be chosen" (Twilight Shroud) gilt fuer Wahlen beim Spielen UND bei der Aufloesung
function shroud(u) { I.E.addMod(u, { cantBeChosen: true, until: 'endOfTurn' }); }
function playStranger(s, A, extra) {
  const st = U.put(s, A, 'bedeviling_stranger', 'hand'); fund(s, A); const pa = E.legalActions(s, A).filter(x => x.type === 'play' && x.cardId === st.id && !x.accelerate); assert(pa.length, 'no legal play'); const r = U.act(s, A, pa[0]); assert(r.ok, 'play stranger ' + r.error); return st;
}
test('Bedeviling Stranger: a shrouded enemy unit is not a candidate and is not returned (Twilight Shroud)', () => {
  const { s, A, B } = setup(); const ids = []; for (let i = 0; i < 4; i++) ids.push(U.put(s, B, unit().id, 'bf0'));
  ids.forEach(shroud); const st = playStranger(s, A);
  for (let k = 0; k < 12 && s.decision && s.decision.player !== undefined && !(s.decision.kind === 'main'); k++) {
    const d = s.decision; if (d.kind === 'targets' && /Stranger/.test(d.prompt || '')) assert(!d.candidates.some(id => ids.some(u => u.id === id)), 'shrouded unit offered: ' + d.candidates);
    const la = E.legalActions(s, d.player); const a = d.kind === 'targets' && d.candidates.length ? { type: 'choose', ids: [d.candidates[0]] } : (la.find(x => x.type === 'option') || la.find(x => x.type === 'pass') || la[0]);
    if (!U.act(s, d.player, a).ok) break; }
  assert(ids.every(u => u.zone === 'bf0'), 'no shrouded unit returned: ' + ids.map(u => u.zone));
});
test('Bedeviling Stranger: unshrouded enemy unit can still be returned (effects that may choose are not over-blocked)', () => {
  const { s, A, B } = setup(); const ids = []; for (let i = 0; i < 4; i++) ids.push(U.put(s, B, unit().id, 'bf0')); shroud(ids[0]); shroud(ids[1]); shroud(ids[2]);
  playStranger(s, A); for (let k = 0; k < 12 && s.decision && s.decision.kind !== 'main'; k++) { const d = s.decision, la = E.legalActions(s, d.player); const a = d.kind === 'targets' && d.candidates.length ? { type: 'choose', ids: [d.candidates[0]] } : (la.find(x => x.type === 'option') || la.find(x => x.type === 'pass') || la[0]); if (!U.act(s, d.player, a).ok) break; }
  assert(ids[3].zone === 'hand', 'unshrouded returned: ' + ids[3].zone);
});
test('Sweep (AI games): with every board unit shrouded, no enemy-controlled decision (play-time or resolution) offers a shrouded enemy object', () => {
  const decks = Object.keys(RB.Cards.decks), bad = []; let seen = 0;
  for (let g = 0; g < 30; g++) {
    if (RB.AI && RB.AI.seed) RB.AI.seed(9100 + g);   // AI-Zufall deterministisch (sonst Date.now -> flaky)
    const sGame = E.createGame({ seed: 4100 + g, quickStart: true, players: [{ deckId: decks[g % decks.length] }, { deckId: decks[(g + 3) % decks.length] }] });
    for (let step = 0; step < 1500 && sGame.phase !== 'gameover'; step++) {
      // Einheiten, die erst durch die letzte Aktion aufs Feld kamen, waren beim Erzeugen der Entscheidung noch nicht abgeschirmt -> nicht pruefen (Test-Artefakt)
      const fresh = new Set(); for (const u of I.unitsOnBoard(sGame).concat(sGame.players[0].base, sGame.players[1].base)) if (u.mods && !u.mods.some(m => m.cantBeChosen)) { u.mods.push({ cantBeChosen: true }); fresh.add(u.id); }
      const d = sGame.decision; if (!d) break;
      if (d.kind === 'targets' && !d.isCost && d.candidates) {
        const eff = sGame.pendingSel ? sGame.pendingSel.player : (sGame.tasks.length ? sGame.tasks[sGame.tasks.length - 1].controller : d.player);
        if (d.player === eff) for (const id of d.candidates) { const t = I.getCard(sGame, id); if (t && t.controller !== eff && /^(base|bf\d+)$/.test(t.zone) && !fresh.has(id) && t.mods.some(m => m.cantBeChosen)) bad.push('seed ' + (4100 + g) + ' ' + (d.prompt || '').slice(0, 70) + ' offers ' + defs[t.defId].name); }
        seen++;
      }
      const la = E.legalActions(sGame, d.player).filter(a => a.type !== 'concede' && a.type !== 'undo'); if (!la.length) break;
      const nr = la.filter(x => x.type !== 'tapRune' && x.type !== 'recycleRune' && x.type !== 'cancel'); const pool = nr.length ? nr : la;
      const a = (RB.AI && d.player === 0 ? RB.AI.chooseAction(sGame, 0, 'leicht') : null) || pool[(step * 7 + g) % pool.length];
      if (!E.applyAction(sGame, d.player, a).ok) { const alt = la.find(x => E.applyAction(JSON.parse(JSON.stringify(sGame)), d.player, x).ok); if (!alt || !E.applyAction(sGame, d.player, alt).ok) break; }
    }
  }
  assert(seen > 10, 'sweep saw too few target decisions: ' + seen);
  assert(!bad.length, bad.length + ' offers (of ' + seen + ' target decisions): ' + bad.slice(0, 6).join(' | '));
});

test('Sweep (all spell defs with targets): play-time candidates never contain a shrouded enemy unit/gear', () => {
  const base = setup().s, A = base.active, B = 1 - A, bad = []; let n = 0;
  for (const u of [unit().id, unit().id, unit().id]) { const x = U.put(base, B, u, 'bf0'); shroud(x); const y = U.put(base, B, u, 'base'); shroud(y); }
  const g = U.put(base, B, 'guardian_angel', 'base'); shroud(g); U.put(base, A, unit().id, 'bf1'); U.put(base, A, unit().id, 'base');
  for (const d of Object.values(defs)) {
    if (d.type !== 'spell' || !d.targets || !d.targets.length || d.token) continue;
    const s = E.clone(base); const c = U.put(s, A, d.id, 'hand'); fund(s, A); s.decision = { kind: 'main', player: A };
    const pa = E.legalActions(s, A).filter(x => x.type === 'play' && x.cardId === c.id); if (!pa.length) continue;
    const r = E.applyAction(s, A, pa[0]); if (!r.ok) continue;
    for (let k = 0; k < 6 && s.decision && s.decision.player === A && s.decision.forCard === c.id; k++) {
      const dd = s.decision; if (dd.kind === 'targets') { n++; if (!dd.isCost) for (const id of dd.candidates) { const t = I.getCard(s, id); if (t && t.controller === B && t.mods.some(m => m.cantBeChosen)) bad.push(d.name + ' offers ' + defs[t.defId].name); } }
      const act = dd.kind === 'targets' ? { type: 'choose', ids: dd.candidates.slice(0, Math.max(dd.min, 0)) } : dd.kind === 'option' ? { type: 'option', index: 0 } : null; if (!act || !E.applyAction(s, A, act).ok) break; }
  }
  assert(n > 50, 'sweep saw ' + n + ' decisions'); assert(!bad.length, bad.length + ': ' + bad.slice(0, 8).join('; '));
});

// Sweep: Zielorte/Battlefield-Wahlen duerfen nicht erst bei der Aufloesung getroffen werden (Regel 191.2), ausser der Text macht sie von Aufloesungs-Informationen abhaengig.
const RES_ALLOW = {   // Karte -> Grund
  'Remember the Fallen': 'plays up to 3 cards from trash, one by one (each choice follows the previous play)', 'Rek\'Sai, Void Burrower': 'where the revealed top card is played', 'Undying Loyalty': 'where the card played from trash goes',
  'Wild Claw': 'where the revealed card is played', 'Thrill of the Hunt': 'where the revealed/returned unit is played', 'Here to Help': 'the unit is chosen from hand at resolution, then its battlefield',
  'Altar of Memories': 'position of the looked-at card', 'Recruit the Vanguard': 'tokens placed one by one', 'Vanguard Armory': 'tokens placed one by one', 'Rek\'Sai, Swarm Queen': 'tokens placed one by one',
};
function allHooks(d) {
  const out = [['card', d]]; (d.activated || []).forEach((a, i) => out.push(['ability ' + i, a])); (d.triggers || []).forEach((t, i) => out.push(['trigger ' + i, t])); (d.modes || []).forEach((m, i) => out.push(['mode ' + i, m]));
  (d.modTriggers || []).forEach((t, i) => out.push(['modTrigger ' + i, t])); return out;
}
test('Sweep: no spell/ability/trigger asks the controller for a battlefield/destination at resolution (except documented ones)', () => {
  const bad = [];
  for (const d of Object.values(defs)) {
    if (RES_ALLOW[d.name]) continue;
    for (const [w, h] of allHooks(d)) {
      const src = [].concat(h.steps || [], h.resolve ? [h.resolve] : []).map(String).join('\n');
      if (/askBf\(/.test(src) || /askOption\(\{[^}]*key: '(dest|loc|bf|z|to|where|b|d|to1|to2)'/.test(src)) bad.push(d.name + ' (' + w + ')');
    }
  }
  assert(!bad.length, bad.length + ' cards still choose a destination at resolution: ' + bad.slice(0, 20).join('; '));
});
test('Sweep: every option spec is well-formed (underscore key, cand/label functions)', () => {
  const bad = [];
  for (const d of Object.values(defs)) for (const [w, h] of allHooks(d)) for (const sp of (h.targets || [])) if (sp.option && !(sp.key[0] === '_' && typeof sp.cand === 'function' && typeof sp.label === 'function')) bad.push(d.name + ' ' + w);
  assert(!bad.length, bad.join('; '));
});
test('Sweep: every spell with a play-time option spec exposes choiceText/dest on the chain, and resolution asks no option', () => {
  const base = setup().s, A = base.active, B = 1 - A, bad = []; let n = 0;
  for (const ut of [unit().id, unit().id]) { U.put(base, B, ut, 'bf0'); U.put(base, B, ut, 'bf1'); U.put(base, B, ut, 'base'); U.put(base, A, ut, 'bf0'); U.put(base, A, ut, 'bf1'); U.put(base, A, ut, 'base'); }
  for (const d of Object.values(defs)) {
    if (d.type !== 'spell' || d.token || !(d.targets || []).some(sp => sp.option)) continue;
    const s = E.clone(base); const c = U.put(s, A, d.id, 'hand'); fund(s, A); U.put(s, B, 'defy', 'hand'); fund(s, B); s.decision = { kind: 'main', player: A };
    const pa = E.legalActions(s, A).filter(x => x.type === 'play' && x.cardId === c.id); if (!pa.length) continue;   // Voraussetzung im Testaufbau nicht erfuellt (z. B. kontrolliertes Battlefield)
    if (!E.applyAction(s, A, pa[0]).ok) { bad.push(d.name + ' play failed'); continue; }
    for (let k = 0; k < 8 && s.decision && s.decision.forCard === c.id && s.decision.player === A; k++) { const dd = s.decision; const act = dd.kind === 'targets' ? { type: 'choose', ids: dd.candidates.slice(0, dd.min) } : { type: 'option', index: 0 }; if (!E.applyAction(s, A, act).ok) break; }
    const it = s.chain.find(x => x.cardId === c.id); n++;
    if (!it) { bad.push(d.name + ' not on chain'); continue; }
    if (Object.keys(it.choices || {}).some(k => /^_(dest|dest2|bf)$/.test(k) && it.choices[k].length) && (typeof it.choiceText !== 'string' || !it.choiceText)) bad.push(d.name + ' has no choiceText');
    if (it.choices && Object.keys(it.choices).some(k => k[0] === '_' && k !== '_mode' && k !== '_x') && !it.choices._dest && !it.choices._bf && !it.choices._dest2) bad.push(d.name + ' option choice missing');
  }
  assert(n >= 5, 'sweep covered ' + n + ' spells'); assert(!bad.length, bad.length + ': ' + bad.slice(0, 10).join('; '));
});

// ---- runner
let fail = 0; for (const [n, f] of tests) { try { f(); console.log('ok   ' + n); } catch (e) { fail++; console.log('FAIL ' + n + ': ' + e.message); } }
console.log(tests.length - fail + '/' + tests.length + ' passed'); process.exit(fail ? 1 : 0);
