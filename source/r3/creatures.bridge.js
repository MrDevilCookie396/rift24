// RB.Presence talks to RB.Critters. While the 3D board is shown, those calls go to the R3 creatures instead (same message
// format); otherwise the Classic implementation of src/critters.js / src/toys.js answers as before.
export function bridgeCritters(active) {
  const bridge = () => {
    const Cr = window.RB && RB.Critters; if (!Cr || Cr.__r3 || typeof Cr.snapshot !== 'function') return !!(Cr && Cr.__r3);
    Cr.__r3 = true;
    for (const name of ['setRole', 'getRole', 'seed', 'snapshot', 'applySnapshot', 'applyIntent']) {
      const classic = Cr[name];
      Cr[name] = function (...a) { const c = active(); if (name === 'setRole' || name === 'seed') { if (classic) classic.apply(Cr, a); wanted[name] = a[0]; } if (!c) return classic ? classic.apply(Cr, a) : undefined; apply(c); return c.net[name](...a); };
    }
    for (const name of ['onIntent', 'onLocalEvent']) {
      const classic = Cr[name];
      Cr[name] = function (cb) { subs[name].push(cb); const c = active(); if (c) c.net[name](cb); return classic ? classic.call(Cr, cb) : () => {}; };
    }
    return true;
  };
  // role / seed / listeners may be set before the 3D board exists
  const wanted = {}, subs = { onIntent: [], onLocalEvent: [] }, seen = new WeakSet();
  function apply(c) {
    if (seen.has(c)) return; seen.add(c);
    for (const n of ['onIntent', 'onLocalEvent']) subs[n].forEach(cb => c.net[n](cb));
    if (wanted.setRole) c.net.setRole(wanted.setRole); if (wanted.seed != null) c.net.seed(wanted.seed);
  }
  if (!bridge()) { let tries = 0; const t = setInterval(() => { if (bridge() || ++tries > 40) clearInterval(t); }, 100); }
}
