// The story layer of R3: cause -> effect -> result, told in the 3D scene. ui.js / fxstory.js keep their timing and semantics
// (opponent speed, backlog, graphics tier, reduced motion) and call these methods instead of drawing DOM / 2D-canvas effects.
// Screen rectangles are accepted everywhere (the hidden DOM board reports the 3D card rects) and turned into world poses.
import { domColor } from './cards.js';

const hexRGB = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const GOLD = [255, 214, 120], DUST = [214, 190, 140];

export function makeStory(c, { now, S, calm, THREE }) {
  const V = new THREE.Vector3(), O = new THREE.Vector3(), D = new THREE.Vector3(), Q = new THREE.Vector3(), F = new THREE.Vector3();
  const st = () => S() || {};
  const motion = () => !!st().fxOn && !calm.matches;
  const q = () => st().fx === 'aus' ? 0 : st().fx === 'reduziert' ? .45 : 1;
  const n = k => Math.round(k * q());
  const defRGB = defId => { try { const d = window.RB.Engine.cardInfo(defId).domains; if (d && d[0]) return hexRGB(domColor(d[0])); } catch (e) { /* unknown */ } return GOLD; };
  const vh = () => c.h || innerHeight;

  /* ---------- screen <-> world ---------- */
  function ray(x, y) { c.ndc.set(x / (c.w || innerWidth) * 2 - 1, 1 - y / vh() * 2); c.ray.setFromCamera(c.ndc, c.camera); O.copy(c.ray.ray.origin); D.copy(c.ray.ray.direction); }
  const dist = () => c.cam.dist;
  // point for a screen position: on the table plane at height h, or - for things over the hand / in the sky - close to the camera
  function at(x, y, h = .35, out = V) {
    ray(x, y); const t = D.y < -.05 ? (h - O.y) / D.y : 0;
    if (t > 0 && t < dist() * 1.35 && y < c.safeBottom) return out.copy(D).multiplyScalar(t).add(O);
    return out.copy(D).multiplyScalar(dist() * .62).add(O);
  }
  // world units per screen pixel at a point
  function wpp(p) { c.camera.getWorldDirection(F); const depth = Math.max(1, Q.copy(p).sub(c.camera.position).dot(F)); return 2 * depth * Math.tan(c.camera.fov * Math.PI / 360) / vh(); }
  const faceCam = () => Math.PI / 2 - c.cam.pitch * Math.PI / 180;
  // pose of a card that covers a screen rectangle while facing the camera (hand, centre stage, chain panel)
  function screenPose(r) {
    const x = r.left + r.width / 2, y = r.top + r.height / 2; ray(x, y); const p = V.copy(D).multiplyScalar(dist() * .6).add(O);
    return { x: p.x, y: p.y, z: p.z, rx: faceCam(), ry: 0, rz: 0, s: Math.max(.05, r.height * wpp(p) / 1.4) };
  }
  // a rectangle -> the pose a card has there
  function rectPose(r, h = .5) {
    if (!r) return null; const y = r.top + r.height / 2;
    if (y > c.safeBottom - 8 || r.top < 0) return screenPose(r);
    const p = at(r.left + r.width / 2, y, h); return { x: p.x, y: p.y, z: p.z, rx: 0, ry: 0, rz: 0, s: Math.max(.3, Math.min(2, Math.min(r.width, r.height) * wpp(p) * 1.05)) };
  }
  const centre = (hFrac = .4) => { const t = st().el && st().el.table, tb = t ? t.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight }; const hh = Math.min(vh() * hFrac, 360), ww = hh / 1.4; return { left: tb.left + tb.width / 2 - ww / 2, top: tb.top + tb.height * .44 - hh / 2, width: ww, height: hh }; };
  const itemPose = it => it && { x: it.x, y: (it.y || 0) + .1, z: it.z, rx: 0, ry: it.rot || 0, rz: 0, s: it.s };
  const find = key => { const l = c.layout; if (!l) return null; for (const it of l.items) if (it.key === key) return it; return null; };
  const deckPose = seat => itemPose(find('deck' + seat + ':0'));
  const runeDeckPose = seat => itemPose(find('rdeck' + seat + ':0'));
  const trashPose = seat => { const it = find('trash' + seat); if (it) return itemPose(it); const z = c.layout && c.layout.zones.find(z => z.kind === 'trash' && z.seat === seat); return z ? { x: z.x, y: .1, z: z.z - .16, rx: 0, ry: 0, rz: 0, s: 1 } : null; };
  const seatOf = it => { if (it.seat != null) return it.seat; const s = st(), e = it.id && s.loc && s.loc[it.id]; if (e && e.pi != null) return e.pi; const me = s.view ? s.view.me : 0; return it.mine === false ? 1 - me : me; };
  const myHand = () => { const t = st().el && st().el.table, n = t && t.querySelector('.hand-me .handrow'); const r = n && n.getBoundingClientRect(); return r && r.width ? { left: r.left + r.width / 2 - 50, top: r.top, width: 100, height: 140 } : { left: innerWidth / 2 - 50, top: innerHeight - 150, width: 100, height: 140 }; };

  let born = 0;
  // where a card that is new on the board comes from (used when no story step says otherwise)
  function origin(it) {
    const k = it.key; if (!it.zone) return null;
    const seat = it.zone === 'ohand' ? null : seatOf(it), mine = it.mine !== false, i = born++;
    if (it.zone === 'ohand') { const me = st().view.me, p = deckPose(+(it.el && it.el.getAttribute('data-owner')) || (st().view.players.length === 2 ? 1 - me : (me + 1 + 2 * it.hand) % 4)); return p && { pose: p, delay: i * 90, dur: 420, arc: .8 }; }
    if (it.zone === 'runes') { const p = runeDeckPose(seat); return p && { pose: p, delay: i * 120, dur: 460, arc: 1.2, flip: true }; }
    if (/^(deck|rdeck|trash|ban|bf:)/.test(k)) return null;
    const hand = mine ? screenPose(myHand()) : { x: 0, y: .7, z: -5.6, rx: .5, ry: 0, rz: 0, s: .82 };
    const foe = hiddenFoe(it); if (foe != null) return { pose: hand, delay: i * 80, dur: 720, arc: 1.9, spin: .06, flip: !mine, onLand: e => veil(e, foe) };
    return { pose: hand, delay: i * 80, dur: 460, arc: 1.3, spin: .12, flip: !mine };
  }
  function land(e, col) {
    const p = e.root.position, s = e.root.scale.x, k = q(); if (!k) return;
    c.parts.ring(now(), p.x, .07, p.z, col || GOLD, s * 1.5, s * 1.8, { life: 440, grow: .8, op: .65 });
    c.parts.burst(now(), p.x, .12, p.z + s * .4, DUST, n(16), { speed: 1.9 * s, size: .1, life: 480 });
  }
  const nudge = (delay, amp) => { if (motion() && st().fx === 'voll') { c.shake.t0 = now() + (delay || 0); c.shake.amp = amp; } };

  /* ---------- a card laid face-down ---------- */
  const hiddenFoe = it => it.ghost ? null : it.glow === 'hidFoe' ? true : it.glow === 'hidMine' ? false : null;
  function veil(e, foe) {   // it settles under a ring of ember (theirs) or violet (yours) that sinks into the card
    const p = e.root.position, s = e.root.scale.x, col = foe ? [255, 120, 60] : [150, 120, 255], t = now(); if (!q()) return;
    c.parts.ring(t, p.x, .08, p.z, col, s * 2.3, s * 2.7, { life: 900, grow: -.45, op: .75 });
    c.parts.burst(t, p.x, .15, p.z, col, n(28), { rise: true, w: s, d: s * 1.3, size: .11, life: 900 });
  }

  /* ---------- flying text ---------- */
  const key = (k, p, sc, op) => ({ k, x: p.x, y: p.y, z: p.z, sc: sc == null ? 1 : sc, op: op == null ? 1 : op });
  const unitAt = p => wpp(p) * Math.max(17, Math.min(28, vh() * .028));
  // a label that stands (or gently rises) over a screen position
  function label(text, cls, x, y, delay, dur, o) {
    const p = at(x, y, .9).clone(), up = motion() ? (o && o.rise != null ? o.rise : .35) : 0, big = o && o.big ? 1.3 : 1;
    const keys = !motion() ? [key(0, p, big), key(1, p, big)] : [key(0, p, .4 * big, 0), key(.16, p, 1.25 * big), key(.3, p, big), key(1, { x: p.x, y: p.y + up, z: p.z - up * .4 }, big)];
    return c.parts.text(now() + (delay || 0), dur, text, cls, keys, unitAt(p));
  }

  const efx = {
    projectile(from, to, col, o = {}) {
      const len = Math.hypot(to.x - from.x, to.y - from.y), dur = o.dur || Math.max(240, Math.min(620, len * .85)), t = now() + (o.delay || 0);
      const a = at(from.x, from.y, .6).clone(), b = at(to.x, to.y, .5).clone(), N = n(34), lift = .7 + a.distanceTo(b) * .1, size = (o.size || 11) / 11;
      for (let i = 0; i <= N; i++) { const k = i / Math.max(1, N), x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k + Math.sin(Math.PI * k) * lift, z = a.z + (b.z - a.z) * k;
        c.parts.particle(t + k * dur, 130, x, y, z, 0, 0, 0, 0, [255, 250, 230], .42 * size); c.parts.particle(t + k * dur, 380, x, y, z, (Math.random() - .5) * .5, (Math.random() - .5) * .4, (Math.random() - .5) * .5, .4, col, .34 * size); }
      return dur;
    },
    impact(x, y, col, o = {}) { const t = now() + (o.delay || 0), p = at(x, y, .4), big = o.big ? 1.5 : 1; c.parts.ring(t, p.x, .09, p.z, col, 1.15 * big, 1.15 * big, { life: 380, grow: 1, op: .6 }); c.parts.burst(t, p.x, p.y, p.z, col, n(26 * big), { speed: 3 * big, size: .17 }); c.parts.particle(t, 220, p.x, p.y, p.z, 0, 0, 0, 0, col, 1.5 * big * q()); if (o.big) nudge(o.delay, .09); },
    wave(rect, col, o = {}) { const t = now() + (o.delay || 0), p = at(rect.left + rect.width / 2, rect.top + rect.height / 2, .06), k = wpp(p); c.parts.ring(t, p.x, .1, p.z, col, rect.width * k, rect.height * k * 1.25, { life: 800, grow: .55, op: .5 }); },
    shatter(rect, col, o = {}) { const t = now() + (o.delay || 0), p = at(rect.left + rect.width / 2, rect.top + rect.height / 2, .2), k = wpp(p); c.parts.shatter(t, p.x, p.y, p.z, col, rect.width * k, rect.height * k, n(30)); },
    trail(from, to, col, o = {}) { const t = now() + (o.delay || 0), a = at(from.x, from.y, .25).clone(), b = at(to.x, to.y, .25).clone(), dur = o.dur || 420, N = n(24); for (let i = 0; i < N; i++) { const k = i / N; c.parts.particle(t + k * dur, 420, a.x + (b.x - a.x) * k, a.y + .15, a.z + (b.z - a.z) * k, (Math.random() - .5) * .3, .25, (Math.random() - .5) * .3, 0, col, .2); } },
    // a streak of light to the score (or any HUD spot)
    dot(from, to, col, o = {}) {
      const dur = o.dur || 620, t = now() + (o.delay || 0), a = at(from.x, from.y, .6).clone(), b = at(to.x, to.y, .6).clone(), N = n(60);
      for (let i = 0; i <= N; i++) { const k = i / Math.max(1, N), e = k * k * (3 - 2 * k), x = a.x + (b.x - a.x) * e, y = a.y + (b.y - a.y) * e + Math.sin(Math.PI * k) * 1.6, z = a.z + (b.z - a.z) * e;
        c.parts.particle(t + k * dur, 150, x, y, z, 0, 0, 0, 0, [255, 250, 225], .5); c.parts.particle(t + k * dur, 460, x, y, z, 0, -.2, 0, 0, col, .34); }
      c.parts.burst(t + dur, b.x, b.y, b.z, col, n(34), { speed: 2.2, size: .14 }); return dur;
    },
    rise(rect, col, o = {}) { const t = now() + (o.delay || 0), p = at(rect.left + rect.width / 2, rect.top + rect.height / 2, .2), k = wpp(p); c.parts.burst(t, p.x, p.y, p.z, col, n(30), { rise: true, w: rect.width * k, d: rect.height * k, size: .16, life: 760 }); },
    flavor(dom, x, y, o = {}) { if (!q()) return; const col = dom ? hexRGB(domColor(dom)) : GOLD, t = now() + (o.delay || 0), p = at(x, y, .4); c.parts.burst(t, p.x, p.y, p.z, col, n(o.big ? 30 : 18), { rise: true, w: 1, d: 1.2, size: .18, life: 700 }); c.parts.ring(t + 90, p.x, .09, p.z, col, 2.2, 2.2, { life: 640, grow: 1, op: .6 }); },
    part(x, y, o, delay) { const p = at(x, y, .5); c.parts.particle(now() + (delay || 0), o.life || 600, p.x, p.y, p.z, (o.vx || 0) * .5, -(o.vy || 0) * 1.1, 0, (o.g || 0) * 6, o.c || GOLD, (o.r || 3) * .05); },
  };

  const api = {
    motion, origin, efx,
    trashOf: it => trashPose(seatOf(it)),
    beginApply() { born = 0; },
    burst(rect, o, delay) { if (!rect) return; const p = at(rect.left + rect.width / 2, rect.top + rect.height / 2, .3); c.parts.burst(now() + (delay || 0), p.x, p.y, p.z, (o && o.color) || GOLD, n((o && o.n) || 12), { speed: ((o && o.speed) || 3) * .6, size: .13 }); },
    /* ---- card flights ---- */
    // a card element ui.js wants to fly from rectangle `from` to where it now is; returns false if 3D has no part in it
    flip(el, from, o) {
      const id = o.id, t = st(); if (id == null) return false;
      const inHand = !!(el && el.closest && el.closest('.hand-me'));
      if (inHand) {
        const r = el.getBoundingClientRect(); if (!r.width) return false;
        const to = screenPose(r), dur = o.dur || 440;
        const leaving = c.cards.leaving.some(e => e.key === id);
        if (leaving) c.cards.exit(id, { kind: 'fly', delay: o.delay, dur, to, done: o.done, arc: 1.4 });
        else {   // out of the deck: face-down all the way, it turns over only in the owner's hand
          const f = rectPose(from) || to, secret = !!(o.reveal || o.backFrom); c.cards.temp(id, o.defId, f, { kind: 'fly', delay: o.delay, dur: secret ? dur + 240 : dur, to, done: o.done, arc: 1.2, face: secret ? 'arrive' : null }); }
        return true;
      }
      if (!c.cards.has(id)) return false;
      const e0 = c.cards.get(id), hid = e0 && hiddenFoe(e0.it), fly = Math.max(hid != null ? 680 : 260, o.dur || 420);
      c.cards.move(id, rectPose(from), o.delay || 0, fly, { arc: hid != null ? 1.9 : o.arc != null ? o.arc : 1.2, spin: .1, flip: !!o.reveal, onLand: e => hid != null ? veil(e, hid) : land(e, o.defId ? defRGB(o.defId) : GOLD) });
      return true;
    },
    // a card shown big in the middle of the table, then put where it belongs (opponent plays, chain items)
    present(o) {
      const hh = centre(o.frac || .42), via = screenPose(hh), col = o.defId ? defRGB(o.defId) : GOLD, total = o.total, p1 = o.fly / total, p2 = (o.fly + o.hold) / total;
      const from = (o.from && screenPose(o.from)) || via;
      if (o.id != null && c.cards.has(o.id)) { c.cards.move(o.id, from, o.delay || 0, total, { via, p1, p2, arc: 1, flip: o.flip, force: true, onLand: e => { land(e, col); nudge(0, .05); } }); }
      else { const to = (o.to && screenPose(o.to)) || via; c.cards.temp('show:' + (o.id != null ? o.id : o.defId), o.defId, from, { kind: 'fly', delay: o.delay, dur: total, to: Object.assign({}, to, { s: to.s * (o.to ? 1 : .9) }), via, arc: .6, color: col }); }
      const t = now() + (o.delay || 0) + o.fly; c.parts.burst(t, via.x, via.y, via.z, col, n(24), { speed: 1.6, size: .1 });
    },
    // a spell: fly to the cast spot, glow, discharge, dissolve towards the trash
    cast(o) {
      const via = screenPose(centre(.4)), col = o.defId ? defRGB(o.defId) : [150, 200, 255], from = (o.from && screenPose(o.from)) || via, to = (o.to && rectPose(o.to)) || via, total = Math.max(900, o.total || 900), t = now() + (o.delay || 0);
      c.cards.temp('cast:' + (o.id != null ? o.id : o.defId), o.defId, from, { kind: 'cast', delay: o.delay, dur: total, to, via, color: col });
      c.parts.burst(t + total * .5, via.x, via.y, via.z, col, n(46), { speed: 2.4, size: .12 }); c.parts.ring(t + total * .5, 0, .1, 0, col, 4, 3, { life: 640, grow: 1.2 });
    },
    die(id, delay, defId) { const e = c.cards.get(id); if (!e) return; const col = defRGB(defId || e.it.defId), to = trashPose(seatOf(e.it)); if (e.out) c.cards.exit(id, { kind: 'die', delay, dur: 900, to, color: col });
      c.cards.hideFor('trash' + seatOf(e.it), (delay || 0) + 900);   // not in the trash before it has fallen
      nudge((delay || 0) + 420, .07); },
    banish(id, defId, rect, delay) {
      if (c.cards.leaving.some(e => e.key === id)) c.cards.exit(id, { kind: 'banish', delay, dur: 900 });
      else { const f = rectPose(rect); if (f) c.cards.temp('ban:' + id, defId, f, { kind: 'banish', delay, dur: 900 }); }
      const p = at(rect.left + rect.width / 2, rect.top + rect.height / 2, .2); c.parts.ring(now() + (delay || 0), p.x, .09, p.z, [184, 107, 255], 2.4, 2.4, { life: 900, grow: -.4 });
    },
    toPile(id, zone, seat, delay, dur) { const to = zone === 'runeDeck' ? runeDeckPose(seat) : zone === 'deck' ? deckPose(seat) : trashPose(seat); if (to) c.cards.exit(id, { kind: zone === 'trash' ? 'trash' : 'deck', delay, dur, to }); },
    fly(o) { const f = rectPose(o.from), to = rectPose(o.to); if (!f || !to) return; const face = !o.defId ? null : o.under ? 'down' : o.flip ? 'up' : null; c.cards.temp('fly:' + (o.defId || 'back') + ':' + Math.round(to.x * 10) + ':' + Math.round(o.delay || 0), o.defId, f, { kind: 'fly', delay: o.delay, dur: o.dur || 620, to, arc: 1.2, face }); },
    hold(ids, ms) { if (motion()) for (const id of ids) c.cards.hold(id, ms); },
    // a card goes back into the opponent's hand
    away(id, delay, dur) { c.cards.exit(id, { kind: 'deck', delay, dur, to: { x: 0, y: .7, z: -5.6, rx: .5, ry: 0, rz: 0, s: .82 } }); },
    lunge(id, dir, delay, dur) { c.cards.lunge(id, 0, dir * .8, delay, dur || 640); },
    hit(id, delay) { if (motion()) c.cards.hit(id, delay || 0); },
    ring(rect, col, delay) { if (!rect || !q()) return; const p = at(rect.left + rect.width / 2, rect.top + rect.height / 2, .1), k = wpp(p); c.parts.ring(now() + (delay || 0), p.x, .08, p.z, col || GOLD, rect.width * k * 1.05, rect.height * k, { life: 620, grow: .5, op: .55 }); },
    clash(rect, delay) { if (!rect) return; const t = now() + (delay || 0), p = at(rect.left + rect.width / 2, rect.top + rect.height / 2, .7); c.parts.particle(t, 220, p.x, p.y, p.z, 0, 0, 0, 0, [255, 225, 170], 2.4 * q()); c.parts.burst(t, p.x, p.y, p.z, [255, 200, 120], n(44), { speed: 4.4, size: .17 }); c.parts.ring(t, p.x, .09, p.z, [255, 214, 150], 2.8, 2, { life: 520, grow: 1.3, op: .7 }); nudge(delay, .16); },
    // conquer / hold: a banner of light on the battlefield in the controller's colour
    conquer(bfId, col, delay, big) {
      const z = c.layout && c.layout.zones.find(z => z.kind === 'bf' && z.id === bfId); if (!z) return; const t = now() + (delay || 0);
      if (q()) { c.parts.beam(t, z.x, z.z, col, z.w * .8, big ? 4.4 : 3, big ? 1300 : 900); c.parts.ring(t + 80, z.x, .1, z.z, col, z.w * .8, z.d * .9, { life: 1000, grow: .4, op: .5 }); c.parts.burst(t + 120, z.x, .3, z.z, col, n(big ? 60 : 30), { rise: true, w: z.w * .8, d: z.d * .7, size: .18, life: 1000 }); }
      if (big) nudge(delay, .1);
    },
    /* ---- numbers and words ---- */
    // chip pops at `a` and flies into `b`
    chip(cls, text, a, b, delay, dur, onArrive) {
      const pa = at(a.left + a.width / 2, a.top + a.height / 2, .9).clone(), pb = at(b.left + b.width / 2, b.top + b.height / 2, .9).clone(), up = { x: pa.x, y: pa.y + .45, z: pa.z - .15 };
      const h = c.parts.text(now() + delay, dur, text, cls, !motion() ? [key(0, pb), key(1, pb)] : [key(0, pa, .3, 0), key(.22, up, 1.35), key(.45, up, 1.1), key(1, pb, .75)], unitAt(pb));
      if (onArrive) setTimeout(() => { try { onArrive(); } catch (e) { /* view already gone */ } }, delay + (motion() ? dur : 0));
      return h;
    },
    label,
    // a standing number that counts up (damage tally, combat totals, Might badge)
    counter(cls, value, x, y, delay) {
      const t0 = now() + delay, h = label(String(value), cls, x, y, delay, 6000, { rise: 0 });
      return { set(v) { h.set(v, now()); }, close(t) { h.close(now() + t); }, cls(cl) { h.cls(cl); }, t0 };
    },
    floatText(text, cls, rect, delay, big) {
      if (!rect) return; const dmg = /\bdmg\b/.test(cls || '') && /^-/.test(String(text));
      label(text, cls, rect.left + rect.width / 2, dmg ? rect.top + rect.height * .25 : rect.top + rect.height / 2, delay, dmg ? 1000 : /^[-+✖]/.test(String(text)) ? 800 : 1100, { rise: dmg ? .8 : .5, big });
    },
    mark(cls, rect, delay, dur) {
      if (!rect || !q()) return; const t = now() + (delay || 0), p = at(rect.left + rect.width / 2, rect.top + rect.height / 2, .5), k = wpp(p), w = rect.width * k, d = rect.height * k;
      if (/slash|crack/.test(cls)) { for (let i = 0; i <= n(28); i++) { const u = i / Math.max(1, n(28)) - .5; c.parts.particle(t + i * 5, 260, p.x + u * w * 1.2, p.y + u * .4, p.z + u * d * .8, 0, 0, 0, 0, /slash/.test(cls) ? [255, 235, 220] : [255, 80, 60], .3 * (1 - Math.abs(u))); } }
      else if (/vortex/.test(cls)) c.parts.ring(t, p.x, .09, p.z, [184, 107, 255], w * 2, w * 2, { life: dur, grow: -.4 });
      else if (/return/.test(cls)) c.parts.burst(t, p.x, p.y, p.z, [140, 200, 255], n(18), { rise: true, w, d, size: .15 });
    },
    skip(soft) { c.cards.finish(soft); if (!soft) c.parts.clear(); c.shake.amp = 0; },
    /* ---- targeting arrows: whatever the DOM layer would have drawn (markers .r3a inside its SVGs) ---- */
    update(t) {
      const s = st(), root = s.el && s.el.game; let used = 0;
      if (root) {
        const list = root.querySelectorAll('svg .r3a');
        for (let i = 0; i < list.length && used < c.parts.arrowCount; i++) {
          const g = list[i], svg = g.ownerSVGElement; if (!svg) continue; const d = g.__a; if (!d) continue;
          let op = 1; if (svg.classList.contains('fx-arrow') || svg.classList.contains('fx-beam')) { op = +getComputedStyle(svg).opacity; if (!(op > .02)) continue; }
          const b = svg.getBoundingClientRect();
          const A = at(d[0] + b.left, d[1] + b.top, .7).clone(), B = at(d[2] + b.left, d[3] + b.top, .45);
          c.parts.setArrow(used++, A, B, d[4], c.camera, t, op * (d[5] == null ? .95 : d[5]));
        }
      }
      c.parts.hideArrows(used);
    },
  };
  return api;
}
