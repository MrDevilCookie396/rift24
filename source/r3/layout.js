// Reads the (hidden) DOM board that ui.js renders from the engine view, and places every element in the 3D arena.
// The DOM stays the single source of structure, state classes and click behaviour; positions here keep its relative layout.
import { HALF_W } from './arena.js';
import { biomeFor } from './biomes.js';
import { domColor } from './cards.js';

const ROW_Z = 3.48, BF_D = 4.46, ROW_D = 2.1, BF_ROW_Z = 1.12;
const UNIT_S = 1.45, GAP = .1;
// Slot packer: items of width w (in card widths, incl. attached gear) and height 1.4 are placed in evenly spaced, centred rows
// inside a w x d area at the largest scale that fits. Slots never overlap. Returns { s, at: [[x, z], ...] } relative to the area centre.
export function pack(widths, W, D, sMax) {
  let s = sMax, rows;
  for (; ; s -= .01) {
    rows = [[]]; let used = 0, ok = true;
    widths.forEach((w, i) => { const ww = w * s; if (ww > W) ok = false; const row = rows[rows.length - 1]; if (row.length && used + GAP + ww > W) { rows.push([i]); used = ww; } else { used += (row.length ? GAP : 0) + ww; row.push(i); } });
    if ((ok && rows.length * 1.4 * s + (rows.length - 1) * GAP <= D + .001) || s <= .2) break;
  }
  const at = [], h = 1.4 * s + GAP;
  rows.forEach((row, r) => { const total = row.reduce((a, i) => a + widths[i] * s, 0) + GAP * (row.length - 1); let x = -total / 2; for (const i of row) { at[i] = [x + widths[i] * s / 2, (r - (rows.length - 1) / 2) * h]; x += widths[i] * s + GAP; } });
  return { s, at };
}
const $$ = (el, s) => Array.from(el.querySelectorAll(s));
const txt = el => (el ? el.textContent.trim() : '');

function rowSlots(x0, x1, team) {   // x positions of a seat row spanning [x0,x1] (left to right for the bottom side): [centre, width]
  const W = team ? [1.42, 1.02, .9, .9, 2.0] : [1.95, 1.5, 1.25, 1.25, 3.75];
  const names = ['legend', 'champ', 'deck', 'trash', 'runes'], out = {}; let x = x0 + .04;
  W.forEach((w, i) => { out[names[i]] = [x + w / 2, w]; x += w + .07; });
  out.base = [(x + x1) / 2, x1 - x - .04]; return out;
}
export function collect(table, S) {
  const v = S.view, me = v.me, idx = S.idx || {}, items = [], zones = [], labels = [], zoneEls = [];
  const rows = $$(table, '.brow[data-seat]');
  const bottom = rows.filter(r => r.classList.contains('me') || r.classList.contains('mate')), top = rows.filter(r => !bottom.includes(r));
  const push = it => { items.push(it); return it; };

  const stateOf = (cw, card) => {
    const c = card.classList;
    return c.contains('picked') ? 'picked' : c.contains('selected') ? 'selected' : c.contains('eq-ok') ? 'cand' : c.contains('cand') ? 'cand' : c.contains('targeted') ? 'targeted' : c.contains('playable') ? 'playable' : c.contains('movable') ? 'movable' : cw.classList.contains('g-act') ? 'act' : null;
  };
  // one .cw element -> item (or null)
  function cardItem(cw, o) {
    if (!cw || cw.classList.contains('empty')) return null;
    const card = cw.querySelector(':scope > .card'); if (!card) return null;
    const id = card.getAttribute('data-card-id') || cw.getAttribute('data-fx');
    const ent = id && idx[id]; const defId = (ent && ent.card && ent.card.defId) || card.getAttribute('data-def-id');
    const isBack = card.classList.contains('back') || !defId;
    const exh = cw.classList.contains('exh') || cw.classList.contains('exh-land');
    const it = Object.assign({ key: o.key || id || o.fallback, id, el: card, cw, defId, back: isBack, s: 1, rot: 0, y: 0, glow: stateOf(cw, card), badges: [] }, o);
    it.key = o.key || id || o.fallback;
    if (exh && !o.upright) { it.rot = -Math.PI / 2; it.dim = true; }
    if (ent && !isBack && !o.plain) {
      const c = ent.card, inf = ent.inf || {}, comp = ent.comp, t = String(inf.type || '').toLowerCase();
      if ((t.indexOf('unit') >= 0 || t.indexOf('token') >= 0)) { const m = comp && comp.might != null ? comp.might : (c.might != null ? c.might : inf.might); if (m != null) it.badges.push(['br', String(m), inf.might != null && m > inf.might ? '#1f8f4a' : inf.might != null && m < inf.might ? '#b4302a' : '#7d5417']); }
      if (c.damage > 0) it.badges.push(['tr', String(c.damage), '#c0201c', '#ffd0c8']);
      if (c.buffed) it.badges.push(['bl', '+1', '#1f8f4a', '#c8ffd8']);
      if (c.stunned) it.badges.push(['c', '✶', '#6a4bb8', '#e4d8ff']);
      const cc = comp && comp.cost != null ? (typeof comp.cost === 'object' ? comp.cost.energy : comp.cost) : null; if (typeof cc === 'number' && inf.energy != null && cc !== inf.energy) it.badges.push(['tl', String(cc), cc < inf.energy ? '#1f8f4a' : '#b4302a']);
    }
    if (cw.classList.contains('has-ab') && cw.querySelector(':scope > .abadge.on')) it.badges.push(['tl', '⚡', '#b98a14', '#fff3b0']);
    return push(it);
  }

  const bfs = $$(table, '.bf[data-bf]');
  const isExh = n => !!n && n.classList.contains('exh');
  // cards of one area: units / gear / hidden, each in its own slot; attached gear sits in a column beside its unit
  function area(slots, cx, cz, W, D, sMax, mine, pre) {
    const units = slots.map(o => {
      if (o.ghost) return { o, eq: [], body: 1, w: 1 };
      const slot = o.n, main = slot.classList.contains('cw') ? slot : slot.querySelector(':scope > .cw');
      const eq = slot.classList.contains('cw') ? [] : $$(slot, ':scope > .eqcard');
      const body = isExh(main) && !o.hidden ? 1.4 : 1;
      return { o, main, eq, body, w: body + (eq.length ? .56 : 0) };
    });
    const p = pack(units.map(u => u.w), W, D, sMax), s = p.s;
    units.forEach((u, i) => {
      const x = cx + p.at[i][0], z = cz + p.at[i][1], ux = x - (u.w - u.body) * s / 2;
      if (u.o.ghost) { push({ key: 'hideghost', el: u.o.el, x: ux, z, y: .22, s, rot: 0, back: true, ghost: true, mine, glow: 'hidMine', badges: [], noShadow: false }); return; }
      const it = cardItem(u.main, Object.assign({ x: ux, z, s, mine, fallback: pre + ':' + i }, u.o.extra)); if (!it) return;
      if (u.o.hidden) { it.back = true; it.glow = it.glow && it.glow !== 'act' ? it.glow : u.o.own ? 'hidMine' : 'hidFoe'; it.badges = [['c', u.o.own ? '?' : '\u2694', u.o.own ? '#2a48a0' : '#8a2a22']]; }
      const g = u.o.n.querySelector('.gcount'); if (g) it.badges.push(['tr', txt(g), '#3a4258']);
      const n = u.eq.length, es = s * Math.min(.47, .92 / Math.max(1, n));
      u.eq.forEach((c, j) => cardItem(c, { x: ux + u.body * s / 2 + .28 * s, z: z + (j - (n - 1) / 2) * (1.4 * es + .04), s: es, mine, upright: true, fallback: pre + 'e' + i + '.' + j }));
    });
  }
  const seatRow = (row, x0, x1, mine, team) => {
    const seat = +row.getAttribute('data-seat'), m = mine ? 1 : -1, z = ROW_Z * m, sl = rowSlots(x0, x1, team), p = v.players[seat];
    const X = x => mine ? x : -x;     // opponents: point-mirrored like a real table
    const Z = (kind, label) => { const [cx, w] = sl[kind]; const zn = { kind, seat, mine, x: X(cx), z, w, d: ROW_D, label }; zones.push(zn); return zn; };
    const lz = Z('legend', 'Legend'), cz = Z('champ', team ? 'Champ' : 'Champion');
    $$(row, '.zones > .cw').forEach(cw => { const c = cw.querySelector(':scope > .card'); const zone = c && c.getAttribute('data-zone'), zn = zone === 'legend' ? lz : cz; cardItem(cw, { x: zn.x, z, s: Math.min(1.34, (zn.w - .08) / (isExh(cw) ? 1.4 : 1)), mine, plain: zone === 'legend', fallback: 'h' + seat + zone }); });
    // piles
    const ban = row.querySelector('.pile[data-pile="banished"]');
    for (const [name, label] of [['deck', 'Deck'], ['trash', 'Trash']]) {
      const zn = Z(name, label); const el = row.querySelector('.pile[data-pk="' + name + '"]'); if (!el) continue; zoneEls.push({ el, zn });
      const n = +txt(el.querySelector('.pile-n')) || 0; labels.push({ key: name + seat, cls: 'r3-count', x: zn.x, y: .1, z: z + .8, html: String(n) });
      const s = Math.min(1.12, zn.w - .1), pz = z - .16; zn.pz = pz;
      if (name === 'deck') { for (let i = 0; i < Math.min(5, Math.ceil(n / 6)); i++) push({ key: 'deck' + seat + ':' + i, x: zn.x + i * .008, z: pz - i * .008, y: i * .03, s, back: true, badges: [], el, noShadow: i > 0 }); continue; }
      const split = ban ? s * .48 : 0, ts = ban ? s * .48 : s;
      const top = el.querySelector('.pstack .card'); if (top && top.getAttribute('data-def-id')) push({ key: 'trash' + seat, el, x: zn.x - split / 1.8, z: pz, s: ts, defId: top.getAttribute('data-def-id'), badges: [], dim: true, glow: el.classList.contains('cand') || el.classList.contains('playable-pile') ? 'cand' : null });
      if (ban) push({ key: 'ban' + seat, el: ban, x: zn.x + split / 1.8, z: pz, s: ts, back: true, badges: [['c', txt(ban.querySelector('.pile-n')), '#4a3a68']], glow: ban.classList.contains('playable-pile') ? 'cand' : null });
    }
    // runes: own grid, every rune in its own cell
    const rz = Z('runes', 'Runes');
    const rdEl = row.querySelector('.pile[data-pk="runeDeck"]'), dw = rdEl ? (team ? .44 : .62) : 0, dside = mine ? -1 : 1;   // the rune deck: a small stack at the inner end of the rune row
    if (rdEl) { const n = +txt(rdEl.querySelector('.pile-n')) || 0, dx = rz.x + dside * (rz.w / 2 - dw / 2 - .05); zoneEls.push({ el: rdEl, zn: { x: dx, z: z - .17, w: dw, d: 1.1 } }); for (let i = 0; i < Math.min(3, Math.ceil(n / 4)); i++) push({ key: 'rdeck' + seat + ':' + i, x: dx + i * .006, z: z - .17 - i * .006, y: i * .025, s: dw - .1, back: true, badges: [], el: rdEl, noShadow: i > 0, seat }); }
    const rcw = $$(row, '.rlane .cw'), rp = pack(rcw.map(c => isExh(c) ? 1.4 : 1), rz.w - .12 - dw, 1.62, team ? .7 : .9);
    rcw.forEach((cw, i) => cardItem(cw, { x: rz.x - dside * dw / 2 + rp.at[i][0], z: z - .17 + rp.at[i][1], s: rp.s, mine, fallback: 'r' + seat + i, seat, zone: 'runes' }));
    const rl = row.querySelector('.rlane'); if (rl) zoneEls.push({ el: rl, zn: rz });
    { const rc = row.querySelector('.rcnt'), pool = row.querySelector('.pool'), pw = pool ? $$(pool, '.pl-p').reduce((a, e) => a + (+txt(e.querySelector('b')) || 0), 0) : 0, en = pool ? +txt(pool.querySelector('.pl-e b')) || 0 : 0;
      if (rc) labels.push({ key: 'runes' + seat, cls: 'r3-runes' + (mine ? ' me' : ' opp'), x: rz.x, y: .1, z: z + .86, html: `<b>${rc.getAttribute('data-ready')}</b>/${rc.getAttribute('data-total')} <i>\u26a1${en}</i><i>\u25c6${pw}</i>` }); }
    // base
    const be = row.querySelector('.base'); const bz = Z('base', mine && seat === me ? 'Your base' : 'Base');
    if (be) {
      zoneEls.push({ el: be, zn: bz }); bz.state = be.classList.contains('dest-hover') ? 'hover' : be.classList.contains('dest-bad') ? 'bad' : be.classList.contains('dest-ok') || be.classList.contains('cand') ? 'ok' : null;
      area($$(be, '.units > .cw, .units > .uw, .units > .gearrow > .gslot').map(n => ({ n, extra: { seat, zone: 'base' } })), bz.x, z, bz.w - .16, ROW_D - .06, team ? 1.15 : UNIT_S, mine, 'b' + seat);
    }
    if (team) labels.push({ key: 'name' + seat, cls: 'r3-name' + (mine ? ' me' : ' opp') + (v.active === seat ? ' act' : ''), x: (lz.x + cz.x) / 2, y: .1, z: z + .96, html: `${esc(seat === me ? 'You' : p.name)} <b>${p.points || 0}</b>` });
  };
  const layRows = (list, mine) => { if (list.length === 1) seatRow(list[0], -HALF_W, HALF_W, mine, false); else list.forEach((r, i) => { const left = mine ? i === 0 : i === 1; const a = left ? [-HALF_W + .05, -.08] : [.08, HALF_W - .05]; seatRow(r, mine ? a[0] : -a[1], mine ? a[1] : -a[0], mine, true); }); };
  layRows(bottom, true); layRows(top, false);

  // battlefields: the battlefield card is a large inlay in its own column (left), units in one row per side
  const n = bfs.length || 1, gap = .18, W = HALF_W * 2 - .3, lw = (W - gap * (n - 1)) / n;
  bfs.forEach((be, i) => {
    const id = be.getAttribute('data-bf'), bf = v.battlefields.find(b => b.id === id); if (!bf) return;
    const cx = -W / 2 + lw / 2 + i * (lw + gap);
    let inf = null; try { inf = window.RB.Engine.cardInfo(bf.card.defId); } catch (e) { /* unknown */ }
    const color = inf && inf.domains && inf.domains[0] ? domColor(inf.domains[0]) : ({ highland: '#7a6fe0', cliffs: '#e08a50', valley: '#5fae6a' })[biomeFor(inf)];
    const zn = { kind: 'bf', id, x: cx, z: 0, w: lw, d: BF_D, color, mine: bf.controller === me, label: inf ? inf.name : '' };
    zn.state = be.querySelector(':scope > .hs-ov > .hs-hide.on') ? 'hide' : be.classList.contains('dest-hover') ? 'hover' : be.classList.contains('dest-bad') ? 'bad' : be.classList.contains('dest-ok') || be.classList.contains('cand') || be.classList.contains('aim-tgt-ok') ? 'ok' : null;
    // Play / Hide halves of a drop (the DOM overlay sits on the invisible board): same words, on the 3D battlefield
    const ov = be.querySelector(':scope > .hs-ov');
    if (ov) { const both = !!ov.querySelector('.hs-play'); for (const [half, fx] of [['hide', both ? -.25 : 0], ['play', .25]]) { const h = ov.querySelector(':scope > .hs-' + half); if (!h) continue; const cost = txt(h.querySelector('small')).replace('Cost: ', '');
      labels.push({ key: 'drop' + half + id, cls: 'r3-drop ' + half + (h.classList.contains('on') ? ' on' : ''), x: cx + lw * fx, y: .6, z: -BF_D / 2 + .35, html: (half === 'hide' ? 'Hide' : 'Play') + (cost ? ' <small>(' + esc(cost) + ')</small>' : '') }); } }
    zn.ctl = bf.controller == null ? null : be.classList.contains('ctl-me') ? 'me' : 'opp'; zn.contested = !!bf.contested;
    zones.push(zn); zoneEls.push({ el: be, zn });
    const bs = lw > 7 ? 1.95 : 1.4, colW = 1.4 * bs + .16, cardX = cx - lw / 2 + .08 + colW / 2;
    cardItem(be.querySelector('.cw.bfc'), { key: 'bf:' + id, x: cardX, z: -.16, y: .2 * bs / 1.95, s: bs, tilt: .2, plain: true, upright: true, floor: .05 });
    const mightW = .62, ux0 = cardX + colW / 2 + .06, ux1 = cx + lw / 2 - mightW;
    for (const [sel, mine] of [['.bf-side.opp', false], ['.bf-side.me', true]]) {
      const side = be.querySelector(sel); if (!side) continue;
      const units = $$(side, '.units > .cw, .units > .uw'), list = units.map(n => ({ n, extra: { zone: 'bf', bf: id } }));
      $$(be, '.bf-hid .cw.hid-slot').forEach(c => { const own = c.classList.contains('own-me'); if (own === mine) list.push({ n: c, hidden: true, own, extra: { plain: true, upright: true, zone: 'bf', bf: id } }); });
      if (mine && be.querySelector(':scope > .hs-ov > .hs-hide.on')) list.push({ ghost: true, el: be });   // preview: the face-down card already takes its slot
      $$(be, '.bf-gear .cw').forEach(c => { if (c.classList.contains('mine') === mine) list.push({ n: c }); });
      area(list, (ux0 + ux1) / 2, (mine ? 1 : -1) * BF_ROW_Z, ux1 - ux0, 2.08, UNIT_S, mine, 'u' + id + sel);
      let might = 0; for (const s of units) { const cwm = s.classList.contains('cw') ? s : s.querySelector(':scope > .cw'); const c = cwm && cwm.querySelector(':scope > .card'); const e = c && idx[c.getAttribute('data-card-id')]; if (e && !e.card.stunned) might += (e.comp && e.comp.might != null ? e.comp.might : e.card.might || 0); }
      if (units.length) labels.push({ key: 'might' + id + sel, cls: 'r3-might ' + (mine ? 'me' : 'opp'), x: cx + lw / 2 - mightW / 2, y: .15, z: mine ? .42 : -.42, html: '\u2694 ' + might });
    }
    const flag = txt(be.querySelector('.flag.ctl')), choose = txt(be.querySelector('.bf-choose')), sd = txt(be.querySelector('.flag.sd'));
    labels.push({ key: 'flag' + id, cls: 'r3-flag ' + (zn.ctl || 'none'), x: cardX, y: .2, z: 1.45, html: esc(flag) + (bf.contested ? ' <em>contested</em>' : '') + (sd ? ' <em>' + esc(sd) + '</em>' : '') });
    if (choose) labels.push({ key: 'choose' + id, cls: 'r3-choose', x: cx, y: .5, z: 0, html: esc(choose) });
  });

  // opponents' hands: fans of card backs behind their base
  const hands = $$(table, '.ohand');
  hands.forEach((h, k) => {
    const cnt = +txt(h.querySelector('.cnt')) || 0, m = Math.min(cnt, 10), cx = hands.length > 1 ? (k ? 4.3 : -4.3) : 0;
    for (let i = 0; i < m; i++) { const off = i - (m - 1) / 2; push({ key: 'oh' + k + ':' + i, zone: 'ohand', hand: k, x: cx + off * .5, z: -5.75 + off * off * .012, y: .55 + i * .012, rot: -off * .06, tilt: .62, s: .82, back: true, badges: [], el: h, noShadow: true, sz: -8 }); }
  });

  const sig = v.players.length + '|' + zones.map(z => z.kind + (z.id || '') + z.color + ':' + z.x.toFixed(1)).join();
  return { items, zones, labels, zoneEls, sig };
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
