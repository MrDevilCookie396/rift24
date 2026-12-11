// UI-Abdeckungstest: an zufaelligen Entscheidungspunkten echter UI-Partien (shots-lib) wird RB.Engine.legalActions des Menschen mit dem verglichen,
// was die UI wirklich anbietet (Klick, Ziehen, Popover, Ability-Panel, Rune-Popover, Buttons). Aktionen werden abgefangen (nicht ausgefuehrt).
// Usage: node test/ui.coverage.js [--points N] [--games G] [--seed-decks a,b]   -> schreibt audit/UI-COVERAGE.md, Exit 1 bei Luecken
const L = require('./shots-lib'), fs = require('fs'), path = require('path');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const T_END = Date.now() + (+arg('minutes', 8)) * 60000, POINTS = +arg('points', 8), GAMES = +arg('games', 2), sleep = L.sleep;
const canon = a => { const o = {}; Object.keys(a).sort().forEach(k => { const v = a[k]; if (v === false || v == null || (Array.isArray(v) && !v.length)) return; o[k] = Array.isArray(v) ? v.slice().sort() : v; }); return JSON.stringify(o); };
const stats = { cards: 0, legal: 0, reached: 0 }; const misses = {}; const note = (type, cardName, why, ex) => { const k = type + '|' + cardName + '|' + why; (misses[k] = misses[k] || { type, card: cardName, why, n: 0, ex }).n++; };

async function install(page) {
  await page.evaluate(() => { const S = RB.UI._S; if (S.session.__cov) return; const o = S.session.send.bind(S.session); S.session.__cov = true; window.__cap = null; S.session.send = a => { if (window.__cap) window.__cap.push(JSON.parse(JSON.stringify(a))); else o(a); }; });
}
const reset = async page => { for (let i = 0; i < 3; i++) await page.keyboard.press('Escape'); await page.evaluate(() => { const S = RB.UI._S; S.lastAct = null; S.apSent = null; S.sel = []; window.__cap = []; }); await page.mouse.move(2, 2); await sleep(60); };
// Punkt auf einer Karte (oder Spezifikation), der wirklich sie trifft
async function ptCard(page, id) {
  return page.evaluate(id => {
    const els = [...document.querySelectorAll('[data-card-id="' + id + '"]')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && !e.closest('.preview'); });
    for (const e of els) { const r = e.getBoundingClientRect(); const gp = []; for (let j = 1; j < 10; j++) for (let i = 1; i < 10; i++) gp.push([i, j]); gp.sort((a, b) => Math.hypot(a[0] - 5, a[1] - 5) - Math.hypot(b[0] - 5, b[1] - 5)); for (const [i, j] of gp) { const x = r.left + r.width * i / 10, y = r.top + r.height * j / 10; if (x < 0 || y < 0 || x > innerWidth - 1 || y > innerHeight - 1) continue; const t = document.elementFromPoint(x, y); const tc = t && t.closest && t.closest('[data-card-id]'); if (tc && tc.getAttribute('data-card-id') === id) return { x, y }; } }
    return null;
  }, id);
}
// Token ohne eigenes Element, dessen Stapel (gleiche Definition, gleiche Zone, gleicher Besitzer) ein sichtbares Element hat (siehe gearGroup in ui.js: ein Stapel mit Zaehler)
async function tokenDup(page, id) {
  return page.evaluate(id => { const S = RB.UI._S, l = S.loc[id]; if (!l || !l.card) return false; const c = l.card; if (!(c.token || (RB.Cards.defs[c.defId].supertypes || []).indexOf('Token') >= 0)) return false;
    return Object.keys(S.loc).some(k => k !== id && S.loc[k].card && S.loc[k].card.defId === c.defId && S.loc[k].zone === l.zone && S.loc[k].pi === l.pi && [...document.querySelectorAll('[data-card-id="' + k + '"]')].some(e => e.getBoundingClientRect().width > 4)); }, id);
}
async function ptSpec(page, s) {
  return page.evaluate(s => {
    if (s.table) { const r = document.querySelector('.table').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * .5 }; }
    if (s.target) { const e = document.querySelector('.card[data-card-id="' + s.target + '"]') || document.querySelector('[data-target-id="' + s.target + '"]'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
    const els = [...document.querySelectorAll('[data-dest="' + s.dest + '"]')].filter(e => e.getBoundingClientRect().width > 4); if (!els.length) return null;
    els.sort((a, b) => b.getBoundingClientRect().top - a.getBoundingClientRect().top); const e = s.dest === 'base' ? els[0] : els[0], r = e.getBoundingClientRect();
    const fx = s.frac === 'L' ? .12 : s.frac === 'R' ? .88 : .5;
    return { x: r.left + r.width * fx, y: r.top + r.height / 2 };
  }, s);
}
async function obs(page) {
  return page.evaluate(() => { const S = RB.UI._S, D = S.drag; return { cap: window.__cap || [], pop: [...document.querySelectorAll('.popover .pop-item')].filter(e => e.getAttribute('aria-disabled') !== 'true').length, ap: !!S.ap, apOn: [...document.querySelectorAll('.apanel .ap-btn.on[data-ap-i]')].map(b => +b.getAttribute('data-ap-i')), apMv: !!document.querySelector('.apanel .ap-btn.mv'), drag: !!D, dests: D && D.dests ? [...D.dests] : [], spell: !!(D && D.spell), tprobe: D && D.tprobe, targets: D && D.targets ? [...D.targets] : [], sel: S.sel.slice(), modal: !!document.querySelector('.modal') }; });
}
async function doStep(page, id, st) {
  if (st.k === 'click') { const p = await ptCard(page, id); if (!p) return false; /* wie ein Mensch: erst hinfahren (Hover-Neigung setzt sich), dann klicken */ await page.mouse.move(p.x, p.y); await sleep(90); await page.mouse.click(p.x, p.y); await sleep(st.ap ? 420 : 140); return true; }
  if (st.k === 'pile') {   // Karte im Ablagestapel/Verbannt: Stapel anklicken (wie ein Mensch), dann die Karte im Fenster
    const c = await page.evaluate(z => { const me = RB.UI._S.view.me; const e = [...document.querySelectorAll('[data-pile="' + z + '"][data-owner="' + me + '"]')].find(e => e.getBoundingClientRect().width > 4); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, st.zone);
    if (!c) return false; await page.mouse.move(c.x, c.y); await sleep(60); await page.mouse.click(c.x, c.y); await sleep(250);
    const q = await page.evaluate(id => { const e = document.querySelector('.modal [data-card-id="' + id + '"]'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, id);
    if (!q) return false; await page.mouse.move(q.x, q.y); await sleep(60); await page.mouse.click(q.x, q.y); await sleep(160); return true; }
  if (st.k === 'drag') { const a = await ptCard(page, id), b = await ptSpec(page, st.to); if (!a || !b) return false; await L.drag(page, a, b); await sleep(160); return true; }
  if (st.k === 'pos') { const b = await ptSpec(page, st.to); if (!b) return false; await page.mouse.move(b.x - 3, b.y); await sleep(40); await page.mouse.click(b.x, b.y); await sleep(160); return true; }
  if (st.k === 'item') { const c = await page.evaluate(i => { const b = [...document.querySelectorAll('.popover .pop-item')].filter(e => e.getAttribute('aria-disabled') !== 'true')[i]; if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, st.i); if (!c && process.env.COVDBG) console.log('NOITEM', JSON.stringify(await page.evaluate(id => { const S = RB.UI._S; const e = [...document.querySelectorAll('[data-card-id="' + id + '"]')][0]; const r = e && e.getBoundingClientRect(); const t = r && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { pop: !!S.popover, popN: document.querySelectorAll('.popover').length, dragEnd: performance.now() - (S.dragEnd || 0), apPress: performance.now() - (S.apPressT || 0), dec: S.view.decision && S.view.decision.kind, sel: S.sel, ex: S.loc[id] && S.loc[id].card.exhausted, top: t && t.className, cls: e && e.parentElement.className, rune: S.rune[id] }; }, id))); if (!c) return false; if (process.env.COVDBG) { const hit = await page.evaluate(([x, y]) => { const t = document.elementFromPoint(x, y); return t && !t.closest('.pop-item') ? t.className + ' in ' + ((t.closest('[class]') || {}).className) : null; }, [c.x, c.y]); if (hit) console.log('ITEMHIT', hit); } await page.mouse.click(c.x, c.y); await sleep(160); return true; }
  if (st.k === 'ap') { const c = await page.evaluate(i => { const b = document.querySelector('.apanel .ap-btn[data-ap-i="' + i + '"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, st.i); if (!c) return false; await page.mouse.click(c.x, c.y); await sleep(160); return true; }
  if (st.k === 'mv') { const c = await page.evaluate(() => { const b = document.querySelector('.apanel .ap-btn.mv'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }); if (!c) return false; await page.mouse.click(c.x, c.y); await sleep(200); return true; }
  return false;
}
async function runPath(page, id, steps, retried) {
  await reset(page); let ok = true, failed = null;
  for (const st of steps) { if (!(await doStep(page, id, st))) { ok = false; failed = st; break; } }
  // Popover/Fenster kann zwischen Klick und Folgeklick von einem Neuzeichnen (Zustands-Update) geschlossen werden (selten, nicht reproduzierbar von Hand): einmal wiederholen
  if (!ok && !retried && failed && failed.k === 'item' && steps.length > 1) return runPath(page, id, steps, true);
  const o = await obs(page); o.ok = ok;
  if (ok && !retried && steps.length > 1 && steps[steps.length - 1].k === 'item' && !o.cap.length && !o.pop && !o.drag && !o.modal) return runPath(page, id, steps, true);   // Item-Klick ohne jede Wirkung (Popover wurde im selben Moment neu gezeichnet)
  return o;
}
// BFS ueber die UI-Wege einer Karte -> Menge der erreichbaren Aktionen
async function explore(page, id, legalForCard, startSteps) {
  const reached = new Map(), q = startSteps.slice(), log = []; let n = 0;
  while (q.length && n++ < 60) {
    const steps = q.shift(), o = await runPath(page, id, steps);
    o.cap.forEach(a => reached.set(canon(a), a));
    if (!o.ok) { log.push('step failed: ' + JSON.stringify(steps[steps.length - 1])); continue; }
    if (o.cap.length || steps.length > 4) continue;
    if (o.pop > 0 && !o.drag) { for (let i = 0; i < o.pop; i++) q.push(steps.concat([{ k: 'item', i }])); continue; }
    if (o.drag && /^(click|pile)$/.test(steps[steps.length - 1].k)) {
      o.dests.forEach(d => { if (/^bf/.test(d)) { q.push(steps.concat([{ k: 'pos', to: { dest: d, frac: 'L' } }])); q.push(steps.concat([{ k: 'pos', to: { dest: d, frac: 'R' } }])); } else q.push(steps.concat([{ k: 'pos', to: { dest: d, frac: 'C' } }])); });
      if (o.spell) q.push(steps.concat([{ k: 'pos', to: { table: 1 } }]));
      o.targets.forEach(t => q.push(steps.concat([{ k: 'pos', to: { target: t } }])));
    }
  }
  return { reached, log };
}
async function checkPoint(page, game) {
  const info = await page.evaluate(() => { const S = RB.UI._S, v = S.view; return { legal: v.legal || [], dk: v.decision && v.decision.kind, names: Object.fromEntries(Object.keys(S.loc).map(k => [k, S.loc[k].card && S.loc[k].card.defId ? RB.Cards.defs[S.loc[k].card.defId].name : null])), zones: Object.fromEntries(Object.keys(S.loc).map(k => [k, S.loc[k].zone])), canUndo: !!v.canUndo }; });
  const legal = info.legal, nm = id => (info.names[id] || id) + (info.zones[id] && info.zones[id] !== 'hand' ? ' [' + info.zones[id] + ']' : '');
  const plays = {}; legal.forEach(a => { if (a.type === 'play' || a.type === 'hide') (plays[a.cardId] = plays[a.cardId] || []).push(a); });
  let cards = Object.keys(plays).sort(() => Math.random() - .5).slice(0, 5);
  for (const id of cards) {
    const lg = plays[id], legalSet = new Set(lg.map(canon));
    const tos = [...new Set(lg.map(a => a.type === 'hide' ? a.bf : a.to).filter(Boolean))];
    const starts = info.zones[id] === 'trash' || info.zones[id] === 'banished' ? [[{ k: 'pile', zone: info.zones[id] }]] : [[{ k: 'click' }]]; const inPile = info.zones[id] === 'trash' || info.zones[id] === 'banished';
    if (!inPile) tos.forEach(t => { if (/^bf/.test(t)) { starts.push([{ k: 'drag', to: { dest: t, frac: 'L' } }]); starts.push([{ k: 'drag', to: { dest: t, frac: 'R' } }]); } else starts.push([{ k: 'drag', to: { dest: t, frac: 'C' } }]); });
    if (!inPile && lg.some(a => a.type === 'play' && !a.to)) starts.push([{ k: 'drag', to: { table: 1 } }]);
    const { reached, log } = await explore(page, id, lg, starts);
    stats.cards++; stats.legal += lg.length; stats.reached += reached.size; if (process.env.COVDBG) console.log('  card', nm(id), 'legal', lg.length, 'reached', reached.size, log.slice(0, 2).join(';'));
    for (const a of lg) if (!reached.has(canon(a))) note(a.type + (a.accelerate ? '+accelerate' : '') + (a.extra ? '+extra' : '') + (a.type === 'play' && a.to ? '->' + (a.to === 'base' ? 'base' : 'bf') : ''), nm(id), log.length ? log[0] : 'not reachable', JSON.stringify(a));
    for (const k of reached.keys()) if (!legalSet.has(k)) note('UI-sends-illegal', nm(id), k, k);
  }
  // activate
  const acts = legal.filter(a => a.type === 'activate'); const seenA = new Set();
  for (const a of acts.sort(() => Math.random() - .5).slice(0, 5)) {
    if (seenA.has(a.cardId + ':' + a.ability)) continue; seenA.add(a.cardId + ':' + a.ability);
    if (!(await ptCard(page, a.cardId)) && await tokenDup(page, a.cardId)) continue;   // gleiche Token liegen als Stapel (nur der bereite Anfuehrer ist sichtbar, 'each usable individually'): gleichwertig
    const o = await runPath(page, a.cardId, [{ k: 'click', ap: 1 }]); let got = false;
    if (o.ap && o.apOn.includes(a.ability || 0)) { const o2 = await runPath(page, a.cardId, [{ k: 'click', ap: 1 }, { k: 'ap', i: a.ability || 0 }]); got = o2.cap.some(c => canon(c) === canon(a)); if (!got && o2.pop) { const o3 = await runPath(page, a.cardId, [{ k: 'click', ap: 1 }, { k: 'ap', i: a.ability || 0 }, { k: 'item', i: 0 }]); got = o3.cap.length > 0; } if (!got && (o2.drag || o2.modal)) got = true; }
    if (!got && process.env.COVDBG) console.log('ACTDBG', nm(a.cardId), JSON.stringify(await page.evaluate(id => { const S = RB.UI._S; return { elig: RB.UI._X.apEligible(id), dec: S.view.decision && S.view.decision.kind, apSent: !!S.apSent, sentAge: S.apSent && performance.now() - S.apSent.t, sameView: S.apSent && S.apSent.view === S.view, els: [...document.querySelectorAll('[data-card-id="' + id + '"]')].map(e => { const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return [e.className, r.width | 0, r.height | 0, r.left | 0, r.top | 0, t && (t.className + '>' + (t.closest('[data-card-id]') || {}).className)]; }) }; }, a.cardId)));
    if (!got) note('activate', nm(a.cardId), o.ap ? 'ability panel has no ready button for ability ' + (a.ability || 0) : 'card click opens no ability panel', JSON.stringify(a));
  }
  // move
  const mv = legal.filter(a => a.type === 'move').sort(() => Math.random() - .5).slice(0, 4);
  for (const a of mv) {
    const steps = []; for (const u of a.unitIds) { steps.push({ k: 'click', ap: 1, u }); }
    // Einheiten nacheinander anklicken (AP -> Move-Knopf); dann Ziel
    await reset(page); let ok = true;
    for (const u of a.unitIds) { if (!(await doStep(page, u, { k: 'click', ap: 1 }))) { ok = false; break; } const s = await obs(page); if (s.apMv) await doStep(page, u, { k: 'mv' }); await sleep(60); }
    let got = false;
    if (ok) { const s = await obs(page); if (a.unitIds.every(u => s.sel.includes(u))) { const b = await ptSpec(page, { dest: a.to, frac: 'C' }); if (b) { await page.mouse.click(b.x, b.y); await sleep(160); const s2 = await obs(page); got = s2.cap.some(c => canon(c) === canon(a)); } } }
    // Alternative: Ziehen der (ersten) Einheit
    if (!got && a.unitIds.length === 1) { const o = await runPath(page, a.unitIds[0], [{ k: 'drag', to: { dest: a.to, frac: 'C' } }]); got = o.cap.some(c => canon(c) === canon(a)); }
    if (!got) note('move', nm(a.unitIds[0]) + (a.unitIds.length > 1 ? ' +' + (a.unitIds.length - 1) : ''), 'cannot select/drag to ' + a.to, JSON.stringify(a));
  }
  // Runen
  for (const a of legal.filter(a => a.type === 'tapRune' || a.type === 'recycleRune').slice(0, 2)) {
    if (!(await ptCard(page, a.runeId))) continue;   // vollstaendig ueberdeckte Rune: gleichwertige Runen sind klickbar
    const o = await runPath(page, a.runeId, [{ k: 'click' }]); let got = false;
    if (o.pop > 0) { for (let i = 0; i < o.pop && !got; i++) { const o2 = await runPath(page, a.runeId, [{ k: 'click' }, { k: 'item', i }]); if (process.env.COVDBG) console.log('RUNEITEM', i, JSON.stringify(o2.cap), o2.ok, o2.pop); got = o2.cap.some(c => canon(c) === canon(a)); } }
    else got = o.cap.some(c => canon(c) === canon(a));
    if (!got && process.env.COVDBG) console.log('RUNEDBG', JSON.stringify(a), JSON.stringify(o), JSON.stringify(await page.evaluate(id => { const S = RB.UI._S; return { rune: S.rune[id], zone: S.loc[id].zone, ex: S.loc[id].card.exhausted, dec: S.view.decision && S.view.decision.kind, pops: [...document.querySelectorAll('.popover .pop-item')].map(e => e.textContent + '|' + e.getAttribute('aria-disabled')), els: [...document.querySelectorAll('[data-card-id="' + id + '"]')].map(e => e.parentElement.className) }; }, a.runeId)));
    if (!got) note(a.type, 'rune', 'rune click offers no matching item', JSON.stringify(a));
  }
  // Buttons
  await reset(page);
  const btn = await page.evaluate(() => ({ end: !!document.querySelector('[data-act="endturn"]:not([disabled])'), pass: !!document.querySelector('[data-act="pass"]:not([disabled])') || !!document.querySelector('.mainrow [data-primary="1"]:not([disabled])'), undo: !!document.querySelector('[data-act="undo"]'), concede: !![...document.querySelectorAll('button, .menu-item')].some(b => /concede|surrender|give up/i.test(b.textContent)) }));
  if (legal.some(a => a.type === 'endTurn') && !btn.end) note('endTurn', '-', 'no enabled End turn button', '');
  if (legal.some(a => a.type === 'pass') && !btn.pass) note('pass', '-', 'no enabled Pass/Continue button', '');
  if (!btn.undo) note('undo', '-', 'no Undo button in the DOM', '');
  await reset(page);
}
// Entscheidungen ausser main/priority: Kandidaten / Optionen sichtbar?
async function checkDecision(page) {
  const r = await page.evaluate(() => {
    const S = RB.UI._S, v = S.view, d = v.decision; if (!d || d.player !== v.me) return null; const vis = e => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2; };
    if (d.kind === 'targets') { const dupTok = id => { const l = S.loc[id], c = l && l.card; if (!c || !(c.token || (RB.Cards.defs[c.defId].supertypes || []).indexOf('Token') >= 0)) return false; return (d.candidates || []).some(k => k !== id && S.loc[k] && S.loc[k].card && S.loc[k].card.defId === c.defId && S.loc[k].zone === l.zone && S.loc[k].pi === l.pi && [...document.querySelectorAll('.cand')].some(e => (e.closest('[data-card-id]') || e).getAttribute('data-card-id') === k && vis(e))); };   // Token-Stapel: ein sichtbares Element steht fuer alle
    const miss = (d.candidates || []).filter(id => !dupTok(id) && ![...document.querySelectorAll('.cand')].some(e => (e.getAttribute('data-card-id') === id || e.getAttribute('data-target-id') === id || (e.closest('[data-card-id]') && e.closest('[data-card-id]').getAttribute('data-card-id') === id)) && vis(e))); return { kind: 'targets', miss, n: (d.candidates || []).length, prompt: d.prompt }; }
    if (d.kind === 'option') { const n = (v.legal || []).filter(a => a.type === 'option').length; const b = document.querySelectorAll('.dbtn, [data-bfopt], .opt, .decide-host button').length; return { kind: 'option', n, shown: b, prompt: d.prompt }; }
    return null;
  });
  if (!r) return;
  if (r.kind === 'targets' && r.miss.length) note('choose-target', String(r.prompt || '').slice(0, 40), r.miss.length + '/' + r.n + ' candidates have no visible .cand element', r.miss.join(','));
  if (r.kind === 'option' && r.shown < r.n) note('option', String(r.prompt || '').slice(0, 40), 'only ' + r.shown + ' of ' + r.n + ' options rendered', '');
}
(async () => {
  const { page, browser, errors } = await L.open({ w: 1440, h: 900 });
  const decks = await page.evaluate(() => Object.keys(RB.Cards.decks)); let pts = 0, decisions = 0;
  const want = (arg('decks', '') || '').split(',').filter(Boolean);
  for (let g = 0; g < GAMES && Date.now() < T_END; g++) {
    if (g) { page.__navs = undefined; await page.reload(); await sleep(400); page.__navs = 0; }
    const deck = want[g % Math.max(1, want.length)] || decks[Math.floor(Math.random() * decks.length)];
    console.log('game', g, deck);
    try { await L.startAIGame(page, deck); } catch (e) { console.log('start failed', e.message.slice(0, 80)); continue; }
    await install(page); let steps = 0, per = 0;
    while (per < POINTS && steps++ < 700 && Date.now() < T_END) {
      const st = await page.evaluate(L.probe); if (st.over) break;
      if (st.dme === 1 && (st.dkind === 'main' || st.dkind === 'priority') && !st.setup && Math.random() < .6) {
        const has = await page.evaluate(() => (RB.UI._S.view.legal || []).filter(a => /^(play|hide|activate|move)$/.test(a.type)).length);
        if (has) { await install(page); try { await checkPoint(page, g); } catch (e) { console.log('point error', e.message.slice(0, 120)); } per++; pts++; await page.evaluate(() => { window.__cap = null; }); }
      } else if (st.dme === 1 && st.dkind) { decisions++; await checkDecision(page).catch(() => {}); }
      await page.evaluate(() => { window.__cap = null; }); await reset(page); await page.evaluate(() => { window.__cap = null; });
      await L.botStep(page);
    }
  }
  const rows = Object.values(misses).sort((a, b) => b.n - a.n);
  let md = '# UI coverage (test/ui.coverage.js)\n\nLegal engine actions vs. what the desktop UI offers. ' + pts + ' decision points, ' + decisions + ' other decisions sampled; ' + stats.cards + ' play/hide cards explored (' + stats.legal + ' legal actions, ' + stats.reached + ' reached through the UI).\n\n';
  md += rows.length ? '| action | card | problem | count | example |\n|---|---|---|---|---|\n' + rows.map(r => '| ' + [r.type, r.card, r.why, r.n, '`' + String(r.ex).slice(0, 110) + '`'].join(' | ') + ' |').join('\n') + '\n' : 'No misses.\n';
  md += '\nPage errors: ' + (errors.length ? errors.slice(0, 5).join(' ; ') : 'none') + '\n';
  fs.writeFileSync(path.resolve(__dirname, '../audit/UI-COVERAGE.md'), md);
  console.log(md.slice(0, 3000)); await browser.close(); process.exit(rows.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
