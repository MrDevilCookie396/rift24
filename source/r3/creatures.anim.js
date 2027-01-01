// Procedural animation of a creature rig: gait, hops, breathing, head look, blinks, springs on ears and tails.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const damp = (v, to, k, dt) => v + (to - v) * (1 - Math.exp(-k * dt));

export function makePose() { return { t: 0, ph: 0, speed: 0, turn: 0, look: 0, lookT: 0, pitch: 0, pitchT: 0, blink: 2, sq: 0, sqv: 0, lift: 0, ear: 0, earv: 0, side: 0, sidev: 0, lastY: 0, vy: 0, sleep: 0, cheer: 0, happy: 0, flinch: 0, st: 'idle', cT: 0 }; }

// a: pose state (st, speed in world units/s, turn rate); returns the extra height above ground
export function animate(rig, a, dt, t) {
  const st = a.st, held = st === 'held' || st === 'fly', giggle = st === 'giggle', dizzy = st === 'dizzy', asleep = st === 'sleep', cheer = st === 'cheer' || st === 'hop', happy = st === 'pet' || st === 'happy' || giggle, eat = st === 'eat', sad = st === 'sad' || st === 'shy', curious = st === 'stare' || st === 'notice';
  a.cT += dt; a.sleep = damp(a.sleep, asleep ? 1 : 0, 3, dt); a.happy = damp(a.happy, happy ? 1 : 0, 6, dt); a.cheer = damp(a.cheer, cheer ? 1 : 0, 10, dt); a.flinch = damp(a.flinch, sad ? 1 : 0, 8, dt);
  const mv = clamp(a.speed / (rig.speed || 1), 0, 1.6), moving = mv > .06;
  if (moving) a.ph += dt * (rig.walk === 'hop' ? 2.4 * Math.PI : rig.walk === 'scuttle' ? 17 : 10) * (.55 + mv * .45);
  else if (rig.walk === 'hop') { const r = a.ph % (Math.PI * 2); if (r > .01) a.ph += Math.min(dt * 8, Math.PI * 2 - r); }
  let lift = 0, sq = 0;
  const u = (a.ph % (Math.PI * 2)) / (Math.PI * 2);
  if (rig.walk === 'hop') { const air = u > .22 ? (u - .22) / .78 : 0; lift = Math.sin(air * Math.PI) * .3 * Math.min(1, mv + (u > .22 ? .6 : 0)); sq = moving ? (u < .22 ? -Math.sin(u / .22 * Math.PI) * .16 : Math.sin(air * Math.PI) * .08) : 0; }
  else if (rig.walk === 'float') { lift = .12 + Math.sin(t * 1.5 + a.seed) * .09 - a.sleep * .4; }
  else if (moving) { lift = Math.abs(Math.sin(a.ph)) * (rig.walk === 'scuttle' ? .012 : .035) * mv; }
  if (cheer) { const k = (a.cT * 2.1) % 1; lift = Math.max(lift, Math.sin(k * Math.PI) * .45); sq = k < .12 || k > .9 ? -.14 : .07; }
  const breath = Math.sin(t * (asleep ? 1.5 : 2.7) + a.seed) * (asleep ? .04 : .018);
  if (held) { lift = 0; sq = .09 + Math.sin(t * 9 + a.seed) * .04; }
  if (giggle) sq = Math.sin(t * 24) * .11;
  // squash & stretch spring (also kicked by taps / landings through a.sqv)
  a.sqv += (-(a.sq - sq - breath) * 190 - a.sqv * 17) * dt; a.sq += a.sqv * dt; a.sq = clamp(a.sq, -.35, .35);
  const sy = (1 + a.sq) * (1 - a.sleep * .2) * (1 - a.flinch * .12), sx = (1 - a.sq * .6) * (1 + a.sleep * .08);
  rig.body.scale.set(sx, sy, sx);
  rig.body.rotation.z = (rig.waddle && moving ? Math.sin(a.ph) * rig.waddle : 0) + (rig.walk === 'float' ? Math.sin(t * .9 + a.seed) * .08 - a.turn * .06 : 0) + (a.happy > .05 ? Math.sin(t * 6) * .07 * a.happy : 0);
  if (giggle) rig.body.rotation.z += Math.sin(t * 17 + a.seed) * .16;
  if (dizzy) rig.body.rotation.z += Math.sin(t * 4.2) * .1;
  rig.body.rotation.x = (rig.walk === 'hop' && moving ? (u > .22 ? Math.sin((u - .22) / .78 * Math.PI * 2) * -.16 : .04) : 0) - a.cheer * .14 + a.flinch * -.1;
  // head
  a.look = damp(a.look, asleep ? 0 : a.lookT, 7, dt); a.pitch = damp(a.pitch, asleep ? .42 : eat ? .38 + Math.sin(t * 14) * .14 : happy ? -.18 : sad ? .22 : a.pitchT, 8, dt);
  if (rig.head && rig.kind !== 'crab' && rig.kind !== 'wisp' && rig.kind !== 'frog') { rig.head.rotation.y = a.look; rig.head.rotation.x = a.pitch; rig.head.rotation.z = (curious ? .17 : 0) + a.happy * Math.sin(t * 4) * .12 + a.sleep * .14; }
  else if (rig.head) { rig.head.rotation.y = a.look * .45; rig.head.rotation.x = a.pitch * .45; rig.head.rotation.z = curious ? .1 : 0; }
  if (dizzy && rig.head) { rig.head.rotation.z = Math.cos(t * 5) * .26; rig.head.rotation.x = Math.sin(t * 5) * .18; }
  // eyes: blinks, happy arcs, closed in sleep
  a.blink -= dt; if (a.blink < -.14) a.blink = 1.6 + Math.random() * 3.4;
  const closed = asleep || (happy && a.happy > .4), arc = closed || (a.cheer > .5), blink = a.blink < 0, open = arc ? 0 : blink ? .12 : curious || held ? 1.18 : dizzy ? .45 : a.flinch > .4 ? .7 : 1;
  for (let i = 0; i < rig.eyes.length; i++) { const e = rig.eyes[i]; e.visible = open > 0; e.scale.y = damp(e.scale.y, open || .1, 40, dt); }
  for (let i = 0; i < rig.lids.length; i++) { const l = rig.lids[i]; l.visible = arc; l.rotation.z = asleep ? Math.PI : 0; }
  // springs: ears / antennae / tail follow vertical motion and turning
  const y = lift + (rig.body.scale.y - 1); a.vy = dt > 0 ? (y - a.lastY) / dt : 0; a.lastY = y;
  a.earv += (-a.ear * 120 - a.earv * 9 - clamp(a.vy, -3, 3) * 9) * dt; a.ear = clamp(a.ear + a.earv * dt, -.6, .6);
  a.sidev += (-a.side * 70 - a.sidev * 7 - a.turn * 6) * dt; a.side = clamp(a.side + a.sidev * dt, -.7, .7);
  const droop = a.sleep * .55 + a.flinch * .65;
  for (let i = 0; i < rig.ears.length; i++) { const e = rig.ears[i]; e.g.rotation.x = e.x + a.ear * .5 * e.k - droop + Math.max(0, Math.sin(t * .7 + i * 2.3 + a.seed) - .94) * 3 * e.k * .4; e.g.rotation.z = e.z * (1 + droop) + a.side * .18 * e.k; }
  for (let i = 0; i < rig.tail.length; i++) { const s = rig.tail[i]; s.g.rotation.x = s.x - a.ear * .25 * s.k + Math.sin(t * 2 + i * .8 + a.seed) * .05 - a.sleep * .35; s.g.rotation.z = Math.sin(t * (happy || cheer ? 11 : 1.7) + i * .9 + a.seed) * (happy || cheer ? .28 : .14) * s.k * (1 - a.sleep) + a.side * .3 * s.k; }
  // legs
  for (let i = 0; i < rig.legs.length; i++) {
    const l = rig.legs[i], g = l.g; let rx = 0, dy = 0, rz = 0;
    if (rig.walk === 'hop') { const air = u > .22 ? Math.sin((u - .22) / .78 * Math.PI) : 0; rx = moving || u > .02 ? (l.front ? -air * .8 : air * .9) : 0; }
    else if (rig.walk === 'scuttle') { if (moving) { const s = Math.sin(a.ph + l.ph); rz = s * .22 * (l.side || 1); dy = Math.max(0, s) * .045; } else rz = Math.sin(t * 1.4 + i) * .02; }
    else if (moving) { rx = Math.sin(a.ph + l.ph) * .65 * Math.min(1, mv); dy = Math.max(0, Math.cos(a.ph + l.ph)) * .05 * mv; }
    rx -= a.cheer * (l.front ? 1.1 : .2);
    if (held) { rx = Math.sin(t * 11 + i * 1.9) * .55; dy = -.035; }
    g.rotation.x = damp(g.rotation.x, rx, 22, dt); g.rotation.z = rz; g.position.y = l.y + dy + (l.ground || 0) + a.sleep * .05;
  }
  // wings, arms
  for (let i = 0; i < rig.wings.length; i++) {
    const w = rig.wings[i], fast = cheer || happy || moving && w.flap === 'bird' && lift > .1;
    if (w.flap === 'claw') { w.g.rotation.z = w.s * (a.cheer * 1.05 + Math.sin(t * 1.1 + w.s) * .05 + (curious ? .2 : 0)); w.g.rotation.x = -a.cheer * .5 + (eat ? Math.sin(t * 13 + w.s * 1.6) * .25 : 0); }
    else if (w.flap === 'bird') w.g.rotation.z = w.base + w.s * (a.cheer * (1 + Math.sin(t * 22) * .6) + (fast ? 0 : Math.max(0, Math.sin(t * .8 + a.seed) - .9) * 6 * Math.abs(Math.sin(t * 18))) + a.happy * (.35 + Math.sin(t * 16) * .3));
    else w.g.rotation.y = w.base + w.s * Math.sin(t * (fast ? 16 : asleep ? .8 : w.rate) + a.seed) * (fast ? .6 : w.amp) + w.s * a.sleep * .7;
  }
  if (rig.extra) rig.extra(t + a.seed, a);
  return lift;
}
