/* Riftbound Arena - RB.World3D Themen: Tisch + Battlefield-Dioramen (prozedurale Low-Poly-Geometrie). Siehe docs/WORLD3D.md.
   Lokaler Dioramenraum: x in [-A, A] (A = 2), z in [-1, 1], y nach oben, Boden bei y ~ 0.0 - 0.2. */
(function (root) {
  'use strict';
  const RB = root.RB = root.RB || {}; const W = RB.World3D = RB.World3D || {}; const M = Math, PI = M.PI;
  const U = W.util, fbm = U.fbm, clamp = U.clamp, lerp = U.lerp, reg = (k, f) => W._reg(k, (b, o) => { f(b, o); try { extras(k, b, o); } catch (e) { if (root.console) console.warn('[World3D] extras', k, e); } });
  const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  W._meta = {
    desert: { sky: [.9, .6, .38], sky2: [.98, .8, .55], clouds: .35, stars: 0, neb: [0, 0, 0] }, forest: { sky: [.2, .45, .35], sky2: [.55, .75, .5], clouds: .55, stars: 0, neb: [0, .02, 0] },
    void: { sky: [.14, .04, .26], sky2: [.28, .08, .4], clouds: 0, stars: .9, neb: [.12, .02, .2] }, ice: { sky: [.55, .72, .95], sky2: [.85, .93, 1], clouds: .7, stars: 0, neb: [0, 0, 0] },
    mountain: { sky: [.25, .22, .5], sky2: [.78, .62, .8], clouds: .5, stars: .5, neb: [.03, .02, .08] }, city: { sky: [.3, .26, .36], sky2: [.78, .5, .4], clouds: .45, stars: 0, neb: [.02, .03, .0] },
    sea: { sky: [.2, .4, .7], sky2: [.75, .6, .5], clouds: .6, stars: 0, neb: [0, 0, 0] }, arena: { sky: [.3, .18, .2], sky2: [.8, .45, .3], clouds: .3, stars: 0, neb: [0, 0, 0] },
    temple: { sky: [.25, .3, .5], sky2: [.8, .75, .65], clouds: .45, stars: .15, neb: [0, 0, 0] }, lava: { sky: [.18, .05, .04], sky2: [.55, .16, .06], clouds: 0, stars: 0, neb: [.16, .04, 0] },
    rift: { sky: [.06, .12, .26], sky2: [.12, .3, .5], clouds: 0, stars: .8, neb: [.02, .06, .14] }
  };
  /* ---------------------------------------------------------------- Themenwahl: Schluesselwoerter (Name, dann Text), sonst die kuratierte Zuordnung aus RB.Scenes */
  const KW = [[/desert|\bsand|\bsun\b|shurima|tomb|obelisk|dais|pyramid|monument/, 'desert'], [/forest|grove|willow|\btree|jungle|bandle|wild|brush|conservatory|garden|hunters|papertree|valley/, 'forest'], [/void|\bgate\b|vortex|\bmaw\b/, 'void'],
    [/frost|frozen|freljord|rakelstake|\blair|war camp|snow|glacier|\bice\b|forbidding/, 'ice'], [/targon|\bpeak|\bstar|cosmic|spire|hillock|climb|sigil|mountain|rockfall/, 'mountain'], [/zaun|piltover|warren|alley|market|\bcity|academy|lab\b|nexus|recital|vault/, 'city'],
    [/bilgewater|harbou?r|dock|shipyard|\bsea\b|\bbay\b|pier|reaver|sunken|treasure/, 'sea'], [/arena|amphitheat|plaza|colosseum|pit\b|trifarian|fighting|reckoner/, 'arena'], [/temple|sanctum|shrine|monastery|candlelit|altar|memorial|library|hall|castle|fort|seat of power|dais/, 'temple'], [/ornn|\bforge|lava|volcano|dragon|minefield|magma/, 'lava']];
  const SCN = { city: 'city', desert: 'desert', ice: 'ice', ionia: 'temple', mist: 'temple', void: 'void', harbor: 'sea', mountain: 'mountain', arena: 'arena', castle: 'temple', jungle: 'forest', lava: 'lava', rift: 'rift' };
  W._themeOf = function (def) {
    const nm = (String(def.name || '') + ' ' + String(def.id || '').replace(/^bf_/, '').replace(/_/g, ' ')).toLowerCase().replace(/['’`]/g, ''), tx = String(def.text || '').toLowerCase();
    for (const k of KW) if (k[0].test(nm)) return k[1];
    let sc = 'rift'; try { if (RB.Scenes && RB.Scenes.themeFor) sc = RB.Scenes.themeFor(def); } catch (e) { /* ignore */ }
    if (SCN[sc] && sc !== 'rift') return SCN[sc];
    for (const k of KW) if (k[0].test(tx)) return k[1];
    return 'rift';
  };
  const c3 = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  const sc3 = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
  const edgeK = (x, z, A) => sm(0, .22, M.min(A - M.abs(x), 1 - M.abs(z)) + .02);   // Plateau-Rand
  const DOM = { fury: [1, .35, .22], calm: [.3, .78, .62], mind: [.35, .6, 1], body: [1, .62, .2], chaos: [.75, .38, 1], order: [1, .85, .4], colorless: [.7, .75, .85] };
  const name = b => String((b.def && b.def.name) || '').toLowerCase();
  const AT = (b, x, y, z, f) => { b.push().translate(x, y, z); f(); b.pop(); };
  function ring(b, A) { b.kind = 4; b.em = 0; b.c = [.5, .55, .65, 1]; b.jit = 0; const t = .05, h = .07;
    AT(b, 0, 0, -1 - t / 2, () => b.box(2 * A + 2 * t, h, t)); AT(b, 0, 0, 1 + t / 2, () => b.box(2 * A + 2 * t, h, t)); AT(b, -A - t / 2, 0, 0, () => b.box(t, h, 2)); AT(b, A + t / 2, 0, 0, () => b.box(t, h, 2)); b.kind = 0; b.jit = .05; }
  function ground(b, A, hf, cf, skirtCol) { const R = b.r; b.terrain(A, 1, M.round(A * 14), 14, (x, z) => hf(x, z) * edgeK(x, z, A) + .03, cf, { skirt: .18, skirtCol: skirtCol || [.34, .33, .38] }); void R; }
  // ---- Props
  function oak(b, x, y, z, s, col) { b.push().translate(x, y, z).scale(s); b.blob(0, .01, 0, .3, .2, .32); b.setSway(.5, y + .05, .6 * s); b.color(.36, .24, .14); b.cyl(.058, .036, .3, 7); AT(b, 0, 0, 0, () => b.cyl(.075, .058, .04, 7)); b.color(.3, .2, .12); AT(b, .03, .2, 0, () => { b.rotZ(-.7); b.cyl(.016, .012, .12, 5); }); AT(b, -.03, .24, 0, () => { b.rotZ(.7); b.cyl(.016, .012, .1, 5); });
    const g = (k, f) => [col[0] * k + f, col[1] * k + f * .6, col[2] * k]; b.setSway(1, y + .12 * s, .55 * s);
    b.color(g(.82, 0)); AT(b, 0, .26, 0, () => b.ico(.25, .2, .25, 1, .22)); b.color(g(1, .02)); AT(b, .1, .41, .03, () => b.ico(.18, .15, .18, 1, .22)); b.color(g(.92, 0)); AT(b, -.11, .39, -.04, () => b.ico(.17, .15, .17, 1, .22)); b.color(g(1.12, .04)); AT(b, .01, .5, .02, () => b.ico(.12, .1, .12, 1, .2));
    b.color(g(.7, 0)); AT(b, .15, .22, .1, () => b.ico(.09, .07, .09, 0, .2)); b.setSway(0); b.pop(); }
  function pine(b, x, y, z, s, col, snow) { b.push().translate(x, y, z).scale(s); b.blob(0, .01, 0, .22, .16, .3); b.color(.3, .2, .12); b.cyl(.04, .03, .16, 6);
    for (let i = 0; i < 5; i++) { b.setSway(.9, y + .1 * s, .6 * s); const k = .82 + i * .06; b.color(i === 4 && snow ? [.92, .95, 1] : (snow && i % 2 ? [.72, .84, .88] : [col[0] * k, col[1] * k, col[2] * k])); AT(b, 0, .1 + i * .115, 0, () => b.cone(.26 - i * .045, .2, 9)); if (snow && i < 4) { b.color(.9, .94, 1); AT(b, 0, .1 + i * .115 + .15, 0, () => b.cone(.15 - i * .035, .07, 9)); } } b.setSway(0); b.pop(); }
  function cactus(b, x, y, z, s, col) { b.push().translate(x, y, z).scale(s); b.blob(0, .01, 0, .14, .1, .3); b.color(col); b.setSway(.12, y, .5 * s); b.cyl(.04, .04, .3, 6); AT(b, .06, .12, 0, () => { b.rotZ(-1.2); b.cyl(.025, .025, .12, 5); }); AT(b, .115, .17, 0, () => b.cyl(.025, .025, .1, 5)); b.setSway(0); b.pop(); }
  function pyramid(b, x, y, z, r, h, col) { b.push().translate(x, y, z).rotY(.78); b.blob(.0, .01, .04, r * 1.2, r * .9, .3); b.color(col); b.cyl(r, 0, h, 4); b.color(sc3(col, .78)); AT(b, 0, 0, 0, () => b.cyl(r * 1.04, r * .96, h * .12, 4)); AT(b, 0, h * .35, 0, () => b.cyl(r * .72, r * .66, h * .05, 4)); b.color(1, .85, .4); b.em = .5; AT(b, 0, h * .97, 0, () => b.cone(r * .08, h * .1, 4)); b.em = 0; b.pop(); }
  function crystal(b, x, y, z, h, r, col, em, rot) { b.push().translate(x, y, z).rotY(rot || 0); b.blob(0, .01, 0, r * 1.6, r * 1.2, .3); const e = em == null ? .6 : em; b.color(sc3(col, .55)); b.cyl(r * 1.3, r * 1.5, .04, 7);
    b.color(col); b.em = e; b.dipyr(r, h, 6, .28); b.color(sc3(col, 1.15)); b.em = e * 1.2; AT(b, r * 1.05, 0, r * .3, () => { b.rotZ(-.35); b.dipyr(r * .55, h * .62, 5, .28); }); b.color(sc3(col, .9)); AT(b, -r * .95, 0, -r * .35, () => { b.rotZ(.4); b.dipyr(r * .5, h * .5, 5, .28); }); b.em = 0;
    b.glow(0, h * .55, 0, r * 6, col, .38, true); b.emit(1, 2, [-r, h * .3, -r, r, h * 1.1, r], [0, .08, 0], [2, 4], [.012, .02], col, .8); b.pop(); b.em = 0; }
  function pillar(b, x, y, z, h, r, col, broken) { b.push().translate(x, y, z); b.blob(0, .01, 0, r * 2.2, r * 1.7, .3); b.color(sc3(col, .86)); b.cyl(r * 1.55, r * 1.45, .045, 8); AT(b, 0, .045, 0, () => b.cyl(r * 1.3, r * 1.2, .04, 8)); b.color(col); AT(b, 0, .085, 0, () => b.cyl(r, r * .88, h, 10)); b.color(sc3(col, 1.12)); for (let i = 0; i < 3; i++) AT(b, 0, .085 + h * (.2 + i * .28), 0, () => b.cyl(r * 1.02, r * 1.02, .012, 10));
    if (!broken) { b.color(sc3(col, .9)); AT(b, 0, h + .085, 0, () => b.cyl(r * 1.25, r * .95, .05, 10)); b.color(sc3(col, 1.05)); AT(b, 0, h + .135, 0, () => b.box(r * 3, .045, r * 3)); b.color(1, .8, .4); b.em = .4; AT(b, 0, h + .18, 0, () => b.dipyr(r * .45, r * .9, 4, .3)); b.em = 0; } else { b.color(sc3(col, .8)); AT(b, r * 1.6, 0, .02, () => { b.rotZ(1.3); b.cyl(r, r * .9, h * .4, 8); }); b.color(sc3(col, .7)); AT(b, -r * 1.4, 0, r, () => b.ico(r * .6, r * .4, r * .6, 0, .2)); } b.pop(); }
  function lamp(b, x, y, z, h, col, inten) { b.push().translate(x, y, z); b.color(.16, .16, .2); b.cyl(.012, .012, h, 5); b.em = 1; b.color(col); AT(b, 0, h, 0, () => b.ico(.025, .03, .025, 0, 0)); b.em = 0; b.glow(0, h + .02, 0, .34, col, .75); if (inten) b.light(0, h, 0, col, inten, 1.1, .35); b.pop(); }
  function torch(b, x, y, z, h, col) { b.push().translate(x, y, z); b.color(.25, .17, .1); b.cyl(.02, .016, h, 5); b.color(.15, .12, .1); AT(b, 0, h, 0, () => b.cyl(.04, .025, .04, 6)); b.glow(0, h + .06, 0, .3, col || [1, .6, .25], .85); b.emit(0, 5, [-.01, h + .04, -.01, .01, h + .08, .01], [0, .45, 0], [.8, 1.5], [.012, .022], [1, .7, .3], .9); b.pop(); }
  function candle(b, x, y, z, s) { b.push().translate(x, y, z); b.color(.92, .88, .75); b.cyl(.014 * s, .014 * s, .07 * s, 6); b.glow(0, .09 * s, 0, .13 * s, [1, .75, .4], .8); b.pop(); }
  function bannerP(b, x, y, z, h, col, w) { b.push().translate(x, y, z); b.color(.3, .26, .2); b.cyl(.012, .012, h, 5); b.color(col); b.setSway(1.4, y + h * .35, h * .6); w = w || .14; const t = [[0, h, 0], [w, h * .98, 0], [w, h * .6, 0], [w / 2, h * .66, 0], [0, h * .6, 0]]; b.center(-1, 0, 0); b.tri(t[0], t[1], t[2]); b.tri(t[0], t[2], t[4]); b.c = sc3(col, .75).concat(1); b.tri(t[4], t[2], t[3]); b.setSway(0); b.c = col.concat ? col.concat(1) : col; b.pop(); }
  function building(b, x, y, z, w, h, d, col, win, roof) { b.push().translate(x, y, z); b.blob(0, .01, 0, w * .8, d * .8, .3); b.color(sc3(col, .82)); b.box(w * 1.1, .035, d * 1.1); b.color(col); AT(b, 0, .035, 0, () => b.box(w, h, d)); b.center(0, h / 2, 0);
    const em = b.em; b.em = 1; b.color(win); const nx = M.max(1, M.floor(w / .1)), ny = M.max(1, M.floor(h / .12)); for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { if (b.r() < .35) continue; const wx = -w / 2 + (i + .5) * w / nx, wy = .1 + j * (h - .08) / ny; b.quad([wx - .018, wy, d / 2 + .006], [wx + .018, wy, d / 2 + .006], [wx + .018, wy + .04, d / 2 + .006], [wx - .018, wy + .04, d / 2 + .006]); } b.em = em;
    b.color(sc3(col, 1.18)); AT(b, 0, h * .55, 0, () => b.box(w * 1.04, .018, d * 1.04)); b.color(sc3(col, .6)); AT(b, 0, .035, d / 2 + .004, () => b.box(w * .22, M.min(.11, h * .4), .01));
    if (roof === 'cone') { b.color(sc3(col, .6)); AT(b, 0, h + .035, 0, () => b.cone(M.max(w, d) * .66, .2, 4)); b.color(1, .8, .4); b.em = .6; AT(b, 0, h + .23, 0, () => b.cyl(.006, .006, .09, 4)); b.em = 0; b.color(.9, .3, .25); b.setSway(1.2, y + h, .1); AT(b, .02, h + .29, 0, () => { b.tri([0, 0, 0], [.07, -.02, 0], [0, -.04, 0]); b.tri([0, 0, 0], [0, -.04, 0], [.07, -.02, 0]); }); b.setSway(0); }
    else { b.color(sc3(col, .7)); AT(b, 0, h + .035, 0, () => b.box(w * 1.08, .03, d * 1.08)); b.color(sc3(col, .5)); AT(b, w * .28, h + .06, 0, () => b.box(.045, .09, .045)); b.emit(5, 3, [w * .28 - .01, h + .15, -.01, w * .28 + .01, h + .17, .01], [.02, .12, 0], [2, 3.4], [.03, .06], [.75, .75, .78], .5); }
    b.pop(); }
  function boat(b, x, y, z, s, rot, sail) { b.push().translate(x, y, z).rotY(rot).scale(s); b.blob(0, -.005, 0, .3, .12, .25); b.color(.38, .24, .14); const hl = [[-.26, .06, 0], [.26, .06, 0], [.3, .09, 0]];
    b.center(0, .04, 0); const p = (xx, yy, zz) => [xx, yy, zz]; const hull = [[p(-.26, .08, -.08), p(.26, .08, -.08), p(.18, 0, -.04), p(-.2, 0, -.04)], [p(-.26, .08, .08), p(.26, .08, .08), p(.18, 0, .04), p(-.2, 0, .04)]];
    hull.forEach(q => b.quad(q[0], q[1], q[2], q[3])); b.quad(p(.26, .08, -.08), p(.26, .08, .08), p(.18, 0, .04), p(.18, 0, -.04)); b.quad(p(-.26, .08, -.08), p(-.26, .08, .08), p(-.2, 0, .04), p(-.2, 0, -.04)); b.tri(p(.26, .08, -.08), p(.26, .08, .08), p(.38, .12, 0)); b.c = [.3, .19, .12, 1]; b.quad(p(-.26, .08, -.08), p(.26, .08, -.08), p(.26, .08, .08), p(-.26, .08, .08));
    b.color(.3, .22, .15); AT(b, 0, .08, 0, () => b.cyl(.012, .012, .34, 5)); b.color(sail || [.9, .88, .8]); b.setSway(1, y + .15 * s, .3 * s); b.center(-1, 0, 0); b.tri([0, .4, 0], [.0, .14, -.0], [-.16, .12, 0]); b.tri([0, .4, 0], [.16, .12, 0], [0, .14, 0]); b.setSway(0); b.pop(); }
  function rockP(b, x, y, z, r, col) { b.push().translate(x, y, z); b.blob(0, .005, 0, r * 1.2, r, .3); b.color(col); b.rock(r); b.pop(); }
  function pylonHex(b, x, y, z, h, r, col, em) { b.push().translate(x, y, z); b.blob(0, .01, 0, r * 1.8, r * 1.4, .3); b.color(.14, .18, .26); b.cyl(r, r * .8, h, 6); b.color(col); b.em = em; AT(b, 0, h, 0, () => b.dipyr(r * .55, h * .5, 6, .35)); b.em = 0; b.pop(); }

  /* Vordergrund-Schicht (layer 'fg'): hohe Props werden komplett (samt Stamm/Sockel) ins FG-Mesh gebaut und liegen im Spiel ueber den DOM-Karten (dort blenden sie ueber Karten aus).
     Niedrige Props (< FGH lokal) bleiben im Hintergrund unter den Karten. */
  const FGH = .24, hkOf = h => 1 + .36 * (1 - M.min(1, M.max(0, (h - .28) / .5)));
  const edge = (x, z) => M.abs(x) > 1.3;   // Raender des Dioramas: dort stoeren hohe Props keine Karten
  // Hohe Props: komplett im FG gebaut (ueber den Karten), um HK gestreckt (echte Hoehe), Mittelzone nach hinten (Rueckseite/Label-Streifen) geschoben, mit gerichtetem Schlagschatten (auch auf Karten).
  const fgw = (f, hf, ed) => function (b) { const a = arguments, h = hf.apply(null, a);
    if (h < FGH) { f.apply(null, a); return; }
    if (!(RB.World3D && RB.World3D.fgProps)) return;   // Arena 2: lanes show the battlefield ART; tall 3D props would clash with it (RB.World3D.fgProps = true restores them)
    const args = Array.prototype.slice.call(a); if (!edge(a[1], a[3])) args[3] = -1 + (a[3] + 1) * .3 - .02;
    const x = args[1], z = args[3], HK = hkOf(h), rad = M.max(.05, M.min(.17, h * .17));
    b.fgRun(true, () => { b.push().translate(x, 0, z).scale(1, HK, 1).translate(-x, 0, -z); f.apply(null, args); b.pop(); b.cast(x, z, h * HK, rad, .5); }); };
  oak = fgw(oak, (b, x, y, z, s) => .55 * s, true); pine = fgw(pine, (b, x, y, z, s) => .55 * s, true); cactus = fgw(cactus, (b, x, y, z, s) => .3 * s, true); pyramid = fgw(pyramid, (b, x, y, z, r, h) => h, true); crystal = fgw(crystal, (b, x, y, z, h) => h, true);
  pillar = fgw(pillar, (b, x, y, z, h) => h, true); lamp = fgw(lamp, (b, x, y, z, h) => h, true); torch = fgw(torch, (b, x, y, z, h) => h, true); bannerP = fgw(bannerP, (b, x, y, z, h) => h, true); building = fgw(building, (b, x, y, z, w, h) => h, true); pylonHex = fgw(pylonHex, (b, x, y, z, h) => h, true);


  /* ---------------------------------------------------------------- Extras je Thema: Bodenvariation, Kleinprops, Rauch, Laub, leuchtende Runen (nur Geometrie/Partikel, keine zusaetzlichen Draw-Calls) */
  const GY = { desert: .12, forest: .1, ice: .1, sea: .12, arena: .04, temple: .03, lava: .07, void: .06, rift: .06, city: .05, mountain: .1 };
  function tuft(b, x, y, z, s, col) { b.push().translate(x, y, z).scale(s); b.color(col); b.setSway(1, y, .12 * s);
    for (let i = 0; i < 3; i++) { const a = i * 2.1 + x * 7, c = M.cos(a), sn = M.sin(a); b.tri([c * .02, 0, sn * .02], [-c * .02, 0, -sn * .02], [c * .05 + sn * .02, .11 + (i % 2) * .03, sn * .05 - c * .02]); } b.setSway(0); b.pop(); }
  function patches(b, A, y, n, a) { const R = b.r; for (let i = 0; i < n; i++) b.blob(R.r(-A + .3, A - .3), y, R.r(-.8, .8), R.r(.15, .45), R.r(.1, .3), a * R.r(.6, 1.2)); }
  function brazier(b, x, y, z, col, smoke) { b.push().translate(x, y, z); b.blob(0, .01, 0, .16, .12, .3); b.color(.2, .17, .15); b.cyl(.05, .03, .12, 6); b.cyl(.07, .05, .04, 7); b.em = 1; b.color(col); AT(b, 0, .13, 0, () => b.ico(.045, .05, .045, 0, 0)); b.em = 0; b.glow(0, .18, 0, .34, col, .8);
    b.emit(0, 5, [-.03, .16, -.03, .03, .2, .03], [.02, .3, 0], [.8, 1.6], [.012, .02], [1, .7, .3], .9); if (smoke) b.emit(5, 4, [-.03, .2, -.03, .03, .24, .03], [.03, .35, 0], [3, 5], [.09, .15], [.35, .33, .33], .35); b.light(0, .3, 0, col, .35, 1.2, .5); b.pop(); }
  function rune(b, x, y, z, w, rot, col) { b.push().translate(x, y, z).rotY(rot); b.em = 1.1; b.color(col); b.box(w, .006, .012); AT(b, 0, 0, .03, () => b.box(w * .5, .006, .01)); AT(b, w * .25, 0, -.03, () => b.box(.012, .006, .05)); b.pop(); b.em = 0; }
  function extras(k, b, o) {
    const A = o.A, R = b.r, y = GY[k] || .06, low = !!o.low, N = n => low ? M.ceil(n * .5) : n; b.jit = .05; b.em = 0; b.kind = 0;
    if (k === 'forest') {
      patches(b, A, y, N(7), .16); for (let i = 0; i < N(38); i++) tuft(b, R.r(-A + .2, A - .2), y, R.r(-.9, .9), R.r(.7, 1.4), R.pick([[.2, .5, .2], [.3, .58, .2], [.16, .4, .24]]));
      for (let i = 0; i < N(10); i++) { const x = R.r(-A + .3, A - .3), z = R.r(-.8, .85); b.push().translate(x, y, z); b.color(.2, .45, .2); b.cyl(.007, .007, .07, 4); b.em = .45; b.color(R.pick([[1, .85, .3], [1, .5, .65], [.8, .7, 1]])); AT(b, 0, .08, 0, () => b.ico(.022, .014, .022, 0, 0)); b.pop(); b.em = 0; }
      b.emit(3, N(18), [-A, .95, -.9, A, 1.35, .9], [.28, 1.05, 0], [6, 10], [.026, .042], [[.86, .6, .2], [.7, .8, .25], [.9, .42, .2]], .9); b.emit(2, N(10), [-A, .3, -.8, A, .9, .8], [.05, .12, 0], [5, 9], [.05, .09], [1, .95, .7], .22);   // Laub + Lichtstaub (Gottesstrahlen)
      b.glow(-.8, .9, -.5, 1.3, [1, .95, .6], .16, false); b.glow(1.1, .9, -.3, 1.1, [1, .95, .6], .13, false); }
    else if (k === 'desert') {
      patches(b, A, y, N(7), .12); for (let i = 0; i < N(22); i++) tuft(b, R.r(-A + .2, A - .2), y, R.r(-.7, .9), R.r(.6, 1.1), [.72, .6, .3]);
      b.color(.95, .8, .55); for (let i = 0; i < N(14); i++) { const x = R.r(-A + .3, A - .3), z = R.r(-.2, .9); AT(b, x, y + .005, z, () => { b.rotY(R.r(-.4, .4)); b.box(R.r(.3, .7), .006, .012); }); }   // Duenen-Rippel
      brazier(b, -1.75, y, .5, [1, .6, .25], true); brazier(b, 1.75, y, .55, [1, .6, .25], true); bannerP(b, -1.5, y, -.2, .5, [.75, .25, .2], .14); bannerP(b, 1.4, y, -.05, .45, [.9, .7, .25], .14);
      b.emit(2, N(24), [-A, .03, -.4, A, .22, .9], [1.1, .04, .1], [2.5, 4.5], [.03, .06], [.96, .85, .6], .32); }
    else if (k === 'city') {
      patches(b, A, y, N(5), .2); for (let i = 0; i < 6; i++) { const x = R.r(-A + .3, A - .3); b.glow(x, R.r(.3, .8), R.r(-.55, -.3), .24, R.pick([[1, .4, .6], [.4, 1, .8], [1, .8, .3], [.5, .6, 1]]), .6, true); }
      for (let i = 0; i < 3; i++) { const x = R.r(-A + .4, A - .4); b.emit(5, N(4), [x, .9, -.7, x + .08, 1, -.6], [.08, .3, 0], [4, 7], [.1, .17], [.45, .45, .5], .32); }
      for (let i = 0; i < 2; i++) { const x = R.r(-A + .5, A - .5); b.push().translate(x, y, R.r(.35, .8)); b.color(.2, .2, .24); b.cyl(.04, .04, .03, 8); b.pop(); b.emit(5, N(5), [x - .03, .08, .4, x + .03, .1, .5], [.04, .26, 0], [2, 3.5], [.07, .12], [.8, .85, .9], .3); }
      b.emit(0, N(10), [-A, .05, .3, A, .1, .9], [.05, .5, 0], [1, 2], [.01, .018], [.5, 1, .8], .6); }
    else if (k === 'sea') {
      for (let i = 0; i < 3; i++) { const x = R.r(-A + .4, A - .4), z = R.r(-.7, .2); b.push().translate(x, .12, z); b.color(.9, .25, .2); b.ico(.04, .05, .04, 0, 0); b.glow(0, .09, 0, .12, [1, .4, .3], .5); b.pop(); }
      b.emit(4, N(30), [-A, .12, -.9, A, .2, .5], [.35, .2, .1], [2, 4], [.012, .026], [.95, .98, 1], .6); b.emit(2, N(8), [-A, .12, -.9, A, .4, .5], [.1, .06, 0], [5, 8], [.05, .09], [1, .98, .95], .22); }
    else if (k === 'arena') {
      patches(b, A, y, N(7), .16); for (let i = 0; i < N(12); i++) tuft(b, R.r(-1.4, 1.4), y, R.r(-.6, .6), R.r(.5, .8), [.55, .48, .3]);
      brazier(b, -1.2, y, -.85, [1, .55, .2], true); brazier(b, 1.2, y, -.85, [1, .55, .2], true); bannerP(b, -1.9, y, 0, .6, [.7, .2, .2], .16); bannerP(b, 1.9, y, 0, .6, [.2, .35, .7], .16);
      b.emit(0, N(14), [-1.6, .3, -.9, 1.6, .5, .9], [.15, .3, 0], [3, 5], [.01, .016], [1, .85, .4], .8); }
    else if (k === 'temple') {
      patches(b, A, y, N(5), .14); const mc = [.6, .9, 1]; for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2; rune(b, M.cos(a) * .95, y + .005, .45 + M.sin(a) * .45, .1, -a, i % 2 ? [.5, .85, 1] : [1, .8, .45]); }
      b.glow(0, .06, .45, 1.4, mc, .12, false); [-1.4, 1.4].forEach(x => { b.push().translate(x, y, .55); b.color(.4, .38, .36); b.cyl(.07, .09, .1, 8); b.pop(); b.emit(5, N(4), [x - .02, .12, .53, x + .02, .14, .57], [.02, .28, 0], [4, 6], [.08, .13], [.85, .85, .88], .24); b.glow(x, .13, .55, .2, [1, .7, .35], .5); });
      b.emit(4, N(14), [-1.2, .1, -.4, 1.2, .5, .6], [.4, .35, .3], [3, 5], [.012, .02], [.6, .95, 1], .8); }
    else if (k === 'lava') {
      patches(b, A, y, N(6), .24); b.emit(5, N(8), [-1.2, .1, -.7, 1.2, .2, .6], [.06, .5, 0], [4, 7], [.14, .26], [.2, .18, .18], .4); b.emit(3, N(12), [-A, .9, -.8, A, 1.3, .8], [.1, .95, 0], [6, 9], [.018, .03], [.35, .3, .3], .6);
      for (let i = 0; i < N(6); i++) { const x = R.r(-A + .3, A - .3), z = R.r(-.8, .8); b.push().translate(x, y, z); b.em = 1.2; b.color(1, .4, .1); b.box(R.r(.12, .3), .008, .02); b.pop(); } b.em = 0; }
    else if (k === 'void' || k === 'rift') {
      const c = k === 'void' ? [.75, .4, 1] : [.4, .85, 1]; for (let i = 0; i < N(12); i++) rune(b, R.r(-A + .3, A - .3), y + .004, R.r(-.8, .8), R.r(.07, .13), R.r(0, 6.28), c);
      for (let i = 0; i < N(6); i++) { b.push().translate(R.r(-1.6, 1.6), R.r(.3, .9), R.r(-.6, .5)); b.em = .9; b.color(c); b.dipyr(R.r(.025, .05), R.r(.06, .12), 4, .3); b.pop(); } b.em = 0;
      for (let i = 0; i < 5; i++) b.glow(0, .15 + i * .22, 0, .5 - i * .06, c, .16, false);   // Lichtsaeule
      b.emit(4, N(16), [-1.2, .1, -.5, 1.2, .3, .5], [.9, .7, .4], [3, 5], [.012, .022], c, .8); }
    else if (k === 'ice' || k === 'mountain') {
      patches(b, A, y, N(6), .1); for (let i = 0; i < N(10); i++) { const x = R.r(-A + .3, A - .3), z = R.r(-.2, .9); b.push().translate(x, y, z); b.color(.95, .97, 1); b.scale(R.r(.8, 1.6), .3, R.r(.6, 1)); b.ico(.1, .08, .08, 1, .15); b.pop(); }
      b.glow(-1, 1.3, -.9, 1.5, [.3, 1, .7], .2, false); b.glow(1.1, 1.4, -1, 1.7, [.5, .6, 1], .18, false);   // Polarlicht
      b.emit(8, N(5), [-A, .1, -.2, A, .25, .9], [0, 0, 0], [8, 12], [.35, .5], [.8, .9, 1], .2); }
  }

  /* ---------------------------------------------------------------- Themen */
  reg('desert', (b, o) => { const A = o.A, R = b.r;
    ground(b, A, (x, z) => .1 + .1 * M.sin(x * 1.6 + z * .9 + 1) + .07 * M.sin(x * 3.3 - z * 2.1) + .12 * fbm(x * 1.4 + 3, z * 1.4), (x, z, h) => { const k = .74 + h * 1.4; return [.86 * k, .66 * k, .42 * k]; }, [.42, .34, .24]);
    [[-1.05, -.55, .46, .8], [.05, -.72, .62, 1], [1.15, -.52, .4, .64]].forEach(p => pyramid(b, p[0], .12, p[1], p[2], p[3], [.78, .62, .38]));
    for (let i = 0; i < 5; i++) { const x = R.r(-A + .2, A - .2), z = R.r(-.2, .9); cactus(b, x, .12, z, R.r(.7, 1.3), [.3, .5, .26]); }
    for (let i = 0; i < 6; i++) rockP(b, R.r(-A + .2, A - .2), .1, R.r(-.9, .9), R.r(.04, .1), [.55, .42, .3]);
    pillar(b, 1.55, .12, .45, .38, .045, [.8, .66, .45], false); pillar(b, 1.7, .12, .2, .22, .045, [.8, .66, .45], true);
    b.glow(-1.5, 1.2, -.9, 1.2, [1, .85, .5], .38, false); b.light(-.4, .9, -.2, [1, .8, .5], .55, 2.4, 0);
    b.emit(2, 46, [-A, .02, -1, A, .45, 1], [.35, .01, .06], [4, 8], [.05, .1], [.95, .82, .58], .5); b.emit(1, 8, [-A, .1, -.6, A, .4, .8], [.12, 3, 0], [3, 5], [.012, .02], [1, .9, .6], .6);
    ring(b, A); });

  reg('forest', (b, o) => { const A = o.A, R = b.r, nm = name(b), big = /willow|dreaming|bandle|paper|tree/.test(nm);
    ground(b, A, (x, z) => .07 * M.sin(x * 2.1 + z) + .07 * fbm(x * 2 + 5, z * 2) + .03, (x, z, h) => { const n = fbm(x * 2.4, z * 2.4 + 9); const k = .7 + h * 1.6 + n * .35; return [.2 * k, .42 * k, .16 * k]; }, [.28, .22, .16]);
    b.sink('trans'); b.c = [.55, .8, .75, .55]; b.fo = 1; b.kind = 1; b.water(-.5, .1, 1.5, .5, .06, 14, 4, [.45, .72, .7, .55]); b.kind = 0; b.sink('solid');   // Bach
    const gcol = [[.18, .46, .2], [.26, .52, .18], [.14, .38, .22]];
    for (let i = 0; i < 20; i++) { const x = R.r(-A + .4, A - .4), z = R.r(-.8, .85); if (big && M.abs(x) < .5 && z < .1) continue; if (R() < .55) oak(b, x, .1, z, R.r(.7, 1.25), R.pick(gcol)); else pine(b, x, .1, z, R.r(.7, 1.2), [.1, .34, .2]); }
    if (big) b.fgRun(false, () => { b.push().translate(0, .1, -.35); b.blob(0, .01, 0, .5, .35, .35); b.color(.32, .22, .14); b.cyl(.15, .1, .8, 7); b.setSway(1, .5, .9); b.color(.18, .5, .24); for (let i = 0; i < 5; i++) AT(b, M.cos(i * 1.26) * .22, .72 + (i % 2) * .08, M.sin(i * 1.26) * .16, () => b.ico(.3, .22, .3, 1, .2));
      b.color(.28, .6, .3); for (let i = 0; i < 14; i++) { const a = i / 14 * PI * 2, rx = M.cos(a) * .38, rz = M.sin(a) * .3; b.center(0, .8, 0); b.tri([rx, .78, rz], [rx + .02, .78, rz + .01], [rx + .005, .32 + R() * .15, rz]); } b.setSway(0); b.pop(); });
    for (let i = 0; i < 7; i++) { const x = R.r(-A + .2, A - .2), z = R.r(-.8, .9); b.push().translate(x, .1, z); b.color(.9, .88, .8); b.cyl(.01, .012, .05, 5); b.color([.9, .3, .4]); b.em = .35; AT(b, 0, .05, 0, () => b.cone(.035, .035, 6)); b.em = 0; b.glow(0, .07, 0, .14, [.7, 1, .8], .5); b.pop(); }
    b.light(0, .6, .1, [.7, 1, .6], .5, 2.2, .15); b.emit(1, 30, [-A, .1, -.9, A, .6, .9], [.25, .6, 0], [2, 4], [.018, .03], [[.8, 1, .35], [.7, 1, .5]], .9); b.emit(8, 8, [-A, .1, -.8, A, .25, .8], [0, 0, 0], [8, 12], [.35, .5], [.6, .85, .7], .22); b.emit(4, 14, [-A, .1, -1, A, .4, 1], [.5, .4, .1], [4, 7], [.012, .02], [1, 1, .7], .5);
    ring(b, A); });

  reg('void', (b, o) => { const A = o.A, R = b.r;
    ground(b, A, (x, z) => .05 * fbm(x * 3, z * 3) + .02, (x, z, h) => { const k = .75 + h * 3; return [.1 * k, .05 * k, .17 * k]; }, [.1, .06, .16]);
    b.em = 1.1; b.jit = 0; b.c = [.75, .35, 1, 1]; for (let i = 0; i < 9; i++) { let x = R.r(-A + .3, A - .3), z = R.r(-.8, .8), a = R.r(0, 6.28); for (let k = 0; k < 4; k++) { const nx = x + M.cos(a) * .22, nz = z + M.sin(a) * .15; if (M.abs(nx) > A - .1 || M.abs(nz) > .92) break; b.quad([x, .06, z - .006], [nx, .06, nz - .006], [nx, .06, nz + .006], [x, .06, z + .006]); x = nx; z = nz; a += R.r(-1, 1); } } b.em = 0; b.jit = .05;
    pylonHex(b, -.7, .06, -.3, .45, .1, [.7, .35, 1], .9); pylonHex(b, .7, .06, -.3, .45, .1, [.7, .35, 1], .9);
    b.fgRun(false, () => { b.push().translate(0, .06, -.2); b.color(.12, .08, .2); b.cyl(.55, .6, .05, 14); b.em = .9; b.color(.55, .22, .95); for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2; AT(b, M.cos(a) * .42, .06, M.sin(a) * .3, () => { b.rotY(-a); b.box(.1, .5 + .1 * M.sin(i * 2), .03); }); } b.em = 0; b.pop(); });
    b.glow(0, .35, -.2, 1.1, [.8, .35, 1], .55, false); b.light(0, .4, -.1, [.7, .3, 1], 1.1, 2.4, .25);
    for (let i = 0; i < 7; i++) crystal(b, R.r(-A + .2, A - .2), .06, R.r(-.85, .85), R.r(.18, .5), R.r(.04, .09), [.5 + R() * .2, .2, .9], .8, R() * 3);
    for (let i = 0; i < 4; i++) { b.push().translate(R.r(-1.5, 1.5), R.r(.5, .8), R.r(-.6, .5)); b.color(.12, .08, .2); b.ico(R.r(.05, .1), null, null, 1, .3); b.pop(); }
    b.emit(4, 40, [-A, .05, -.9, A, .3, .9], [.7, .6, .35], [3, 6], [.016, .03], [[.8, .45, 1], [.95, .7, 1]], .9); b.emit(8, 7, [-A, .1, -.8, A, .3, .8], [0, 0, 0], [8, 12], [.4, .6], [.5, .15, .8], .22);
    ring(b, A); });

  reg('ice', (b, o) => { const A = o.A, R = b.r, mount = /targon|peak|star|cosmic|spire|hillock|climb|sigil|mountain/.test(name(b));
    ground(b, A, (x, z) => .08 * fbm(x * 2, z * 2) + .04 * M.sin(x * 2.4), (x, z, h) => { const k = .86 + h * .9; return mount ? [.7 * k, .68 * k, .85 * k] : [.84 * k, .9 * k, .98 * k]; }, [.45, .5, .62]);
    b.sink('trans'); b.fo = 1; b.c = [.65, .85, .95, .6]; b.quad([-.9, .075, .25], [.9, .075, .25], [.9, .075, .85], [-.9, .075, .85]); b.sink('solid'); b.fo = 0;
    for (let i = 0; i < 5; i++) { const x = -A + .3 + i * (2 * A - .6) / 4 + R.r(-.2, .2), z = R.r(-.85, -.5), h = R.r(.5, .95), r = R.r(.26, .38); b.fgRun(h > .5 && M.abs(x) > 1.3, () => { b.push().translate(x, .1, z); b.blob(0, .01, 0, r * 1.2, r, .3); b.color(.38, .42, .55); b.cone(r, h, 6); b.color(.95, .97, 1); b.rotY(R() * 3); AT(b, 0, h * .55, 0, () => b.cone(r * .5, h * .45, 6)); b.pop(); }); }
    for (let i = 0; i < 6; i++) { const x = R.r(-A + .3, A - .3), z = R.r(-.2, .9); if (z > .22 && M.abs(x) < .9) continue; pine(b, x, .1, z, R.r(.6, 1), [.12, .32, .26], true); }
    for (let i = 0; i < 5; i++) crystal(b, R.r(-A + .2, A - .2), .09, R.r(-.4, .9), R.r(.12, .3), R.r(.03, .06), [.55, .85, 1], .5, R() * 3);
    b.light(.2, .7, .1, [.6, .85, 1], .6, 2.4, .1); if (mount) b.glow(1.3, 1.1, -.9, 1, [1, .85, .6], .4, false);
    b.emit(3, 150, [-A, .9, -1, A, 1.5, 1], [.35, 1.25, 0], [4, 8], [.014, .028], [.95, .97, 1], .8); b.emit(4, 14, [-A, .1, -.8, A, .5, .8], [.3, .3, .2], [4, 7], [.012, .02], [.8, .95, 1], .6); ring(b, A); });

  reg('city', (b, o) => { const A = o.A, R = b.r, nm = name(b), zaun = /zaun|warren|alley|bar|market|black|lab|recital/.test(nm);
    const wall = zaun ? [[.2, .25, .22], [.3, .28, .24], [.22, .2, .28]] : [[.55, .45, .35], [.38, .45, .52], [.62, .55, .42]], win = zaun ? [.5, 1, .35] : [1, .8, .45], lc = zaun ? [.4, 1, .45] : [1, .78, .4];
    ground(b, A, () => .02, (x, z) => { const s = M.abs(z - .35) < .14 ? .34 : .2 + .06 * fbm(x * 6, z * 6); return zaun ? [s * .8, s * 1, s * .85] : [s * 1.1, s * 1, s * .95]; }, [.22, .22, .26]);
    for (let i = 0; i < 12; i++) { const x = -A + .25 + i * (2 * A - .5) / 11 + R.r(-.08, .08), z = R.r(-.85, -.3), w = R.r(.2, .38), h = R.r(.3, zaun ? .95 : 1.05), d = R.r(.2, .3); building(b, x, .05, z, w, h, d, R.pick(wall), win, R() < .5 ? 'cone' : 'flat'); }
    for (let i = 0; i < 5; i++) building(b, R.r(-A + .3, A - .3), .05, R.r(.6, .85), R.r(.15, .25), R.r(.14, .3), .16, R.pick(wall), win, 'flat');
    if (!zaun) b.fgRun(false, () => { b.push().translate(0, .05, -.55); b.color(.55, .5, .42); b.box(.28, .9, .28); b.color(.75, .62, .3); AT(b, 0, .9, 0, () => b.cone(.2, .24, 4)); b.color(.95, .9, .75); b.em = .4; AT(b, 0, .62, .145, () => b.cyl(.09, .09, .01, 14)); b.em = 0; b.pop(); });
    else for (let i = 0; i < 4; i++) { const x = R.r(-A + .4, A - .4); b.fgRun(M.abs(x) > 1.3, () => { b.push().translate(x, .05, R.r(-.5, .1)); b.color(.3, .34, .3); b.cyl(.025, .025, R.r(.4, .8), 6); b.em = .8; b.color(.4, 1, .4); AT(b, 0, .25, 0, () => b.cyl(.03, .03, .03, 6)); b.em = 0; b.pop(); }); }
    for (let i = 0; i < 6; i++) lamp(b, -A + .35 + i * (2 * A - .7) / 5, .05, .5, .2, lc, i % 3 === 0 ? .55 : 0);
    b.light(0, .5, .2, lc, .5, 2.4, .2); b.emit(5, 12, [-A, .6, -.8, A, 1, -.1], [.05, .12, 0], [5, 9], [.12, .2], zaun ? [.3, .5, .3] : [.5, .5, .55], .3); b.emit(1, 14, [-A, .1, -.3, A, .4, .8], [.2, .6, 0], [2, 4], [.012, .02], lc, .8); ring(b, A); });

  reg('sea', (b, o) => { const A = o.A, R = b.r;
    b.terrain(A, 1, 28, 14, (x, z) => .02 - .0 * z, () => [.2, .26, .32], { skirt: .2, skirtCol: [.22, .24, .3] });
    b.water(-A + .02, -.98, A - .02, .98, .12, 24, 10, [.1, .36, .58, .86]);
    b.color(.45, .3, .18); for (let i = 0; i < 9; i++) { const x = -A + .3 + i * .24; AT(b, x, .02, .72, () => b.box(.2, .03, .38)); if (i % 2 === 0) { AT(b, x, 0, .56, () => b.cyl(.025, .025, .22, 5)); AT(b, x, 0, .9, () => b.cyl(.025, .025, .22, 5)); } }
    boat(b, -.5, .12, .1, 1.1, .2, null); boat(b, .5, .12, -.35, 1.5, 3.3, [.82, .35, .3]); boat(b, 1.4, .12, .3, 1, -.4, [.9, .88, .8]);
    for (let i = 0; i < 4; i++) rockP(b, R.r(-A + .3, A - .3), .1, R.r(-.9, -.5), R.r(.08, .16), [.4, .4, .46]);
    b.color(.5, .34, .2); for (let i = 0; i < 4; i++) AT(b, -A + .4 + i * .12, .05, .62, () => b.box(.08, .09, .08)); lamp(b, -A + .35, .05, .9, .3, [1, .75, .4], .5); lamp(b, A - .45, .05, .9, .3, [1, .75, .4], 0);
    b.glow(1.4, 1, -.9, 1, [1, .85, .6], .3, false); b.emit(8, 8, [-A, .1, -.9, A, .3, .9], [0, 0, 0], [8, 12], [.35, .5], [.8, .85, .9], .2); b.emit(4, 18, [-A, .12, -.5, A, .3, .5], [.4, .3, .1], [3, 5], [.012, .02], [.9, .95, 1], .6); ring(b, A); });

  reg('arena', (b, o) => { const A = o.A, R = b.r;
    ground(b, A, () => .0, (x, z) => { const k = .32 + .08 * fbm(x * 5, z * 5); return [k, k * .96, k * 1.02]; }, [.3, .27, .27]);
    b.push().translate(0, .04, 0).scale(1.55, 1, 1); b.color(.78, .62, .4); b.cyl(.85, .85, .03, 22); b.color(.7, .55, .36); AT(b, 0, .03, 0, () => b.cyl(.55, .55, .004, 18)); b.pop();
    const N = 22; for (let i = 0; i < N; i++) { const a = i / N * PI * 2, x = M.cos(a) * 1.78, z = M.sin(a) * .93; b.push().translate(x, .04, z).rotY(-a); b.color(.5, .46, .44); b.box(.14, .3 + (i % 2) * .06, .3); b.color(.42, .38, .38); AT(b, 0, .3, 0, () => b.box(.16, .03, .34)); b.pop(); if (i % 3 === 0) bannerP(b, x * 1.02, .34, z * 1.02, .42, i % 6 === 0 ? [.75, .15, .12] : [.12, .1, .12]); }
    for (let i = 0; i < 34; i++) { const a = R() * PI * 2, k = R.r(1.05, 1.14); b.push().translate(M.cos(a) * 1.78 * k, .34, M.sin(a) * .93 * k); b.color([R.r(.4, .9), R.r(.2, .5), R.r(.2, .5)]); b.cyl(.025, .02, .06, 5); b.color(.8, .65, .55); AT(b, 0, .06, 0, () => b.ico(.022, .022, .022, 0, 0)); b.pop(); }
    [[-1.55, -.75], [1.55, -.75], [-1.55, .75], [1.55, .75]].forEach(p => { torch(b, p[0], .04, p[1], .3, [1, .6, .25]); b.light(p[0], .4, p[1], [1, .6, .3], .55, 1.6, .5); });
    for (let i = 0; i < 3; i++) { b.push().translate(R.r(-.7, .7), .07, R.r(-.4, .4)); b.color(.5, .52, .56); b.rotZ(1.4 + R() * .3).rotY(R() * 3); b.cyl(.015, .015, .22, 4); b.pop(); }
    b.emit(2, 38, [-1.6, .05, -.8, 1.6, .35, .8], [.3, .12, .04], [3, 6], [.05, .1], [.85, .7, .5], .4); b.emit(0, 14, [-1.6, .1, -.8, 1.6, .2, .8], [.1, .5, 0], [1.5, 3], [.012, .02], [1, .65, .3], .9); ring(b, A); });

  reg('temple', (b, o) => { const A = o.A, R = b.r, nm = name(b), castle = /hall|castle|fort|seat|memorial|dais/.test(nm), ghost = /black rose|sanctum|shadow|abandoned|veil|ruin/.test(nm), gold = castle ? [.7, .75, .9] : [.82, .78, .66], mc = ghost ? [.4, 1, .85] : [1, .78, .4];
    ground(b, A, () => .0, (x, z) => { const k = .3 + .1 * fbm(x * 4, z * 4); return ghost ? [k * .7, k * 1.1, k * .95] : [k * 1.05, k * 1.02, k * .92]; }, [.3, .3, .34]);
    for (let i = 0; i < 3; i++) AT(b, 0, .03 + i * .045, -.2, () => { b.color(sc3(gold, .55 + i * .08)); b.box(2.1 - i * .35, .05, .9 - i * .18); });
    for (let i = 0; i < 6; i++) { const x = -1.55 + i * .62; pillar(b, x, .03, -.7, .62, .05, gold, ghost && i % 3 === 1); if (!castle) pillar(b, x, .03, .75, .45, .045, gold, ghost || i === 2); }
    if (castle) [[-1.7, -.75], [1.7, -.75]].forEach(p => { b.fgRun(true, () => { b.push().translate(p[0], .03, p[1]); b.color(.62, .66, .78); b.cyl(.15, .14, .9, 8); b.color(.3, .4, .75); AT(b, 0, .9, 0, () => b.cone(.19, .3, 8)); b.pop(); }); bannerP(b, p[0] + .16, .6, p[1] + .1, .4, [.3, .5, .95]); });
    b.push().translate(0, .15, -.2); b.color(.55, .52, .5); b.box(.5, .12, .22); b.color(.42, .4, .4); AT(b, 0, .12, 0, () => b.box(.56, .025, .28)); b.pop();
    b.em = .8; b.color(mc); AT(b, 0, .3, -.2, () => b.dipyr(.06, .16, 4, .3)); b.em = 0; b.glow(0, .38, -.2, .6, mc, .55); b.light(0, .45, -.1, mc, .8, 2.2, .25);
    for (let i = 0; i < 8; i++) candle(b, R.r(-1.3, 1.3), .03, R.r(.1, .6), 1); for (let i = 0; i < 4; i++) candle(b, -.2 + i * .13, .27, -.1, .8);
    b.emit(4, 34, [-A, .05, -.9, A, .3, .8], [.5, .5, .3], [4, 7], [.014, .026], ghost ? [[.4, 1, .85], [.6, 1, .9]] : [[1, .85, .5], [1, .95, .7]], .8); b.emit(8, 9, [-A, .08, -.8, A, .25, .8], [0, 0, 0], [8, 12], [.35, .5], ghost ? [.3, .7, .6] : [.8, .75, .65], .2); ring(b, A); });

  reg('lava', (b, o) => { const A = o.A, R = b.r;
    ground(b, A, (x, z) => .03 * fbm(x * 3, z * 3), (x, z, h) => { const k = .75 + h * 2; return [.2 * k, .15 * k, .14 * k]; }, [.14, .1, .1]);
    b.em = 1.3; b.jit = .03; b.c = [1, .42, .08, 1]; for (let r = 0; r < 3; r++) { let x = -A + .1, z = R.r(-.5, .6); for (let k = 0; k < 14; k++) { const nx = x + .3, nz = clamp(z + R.r(-.18, .18), -.85, .85); b.quad([x, .11, z - .05], [nx, .11, nz - .05], [nx, .11, nz + .05], [x, .11, z + .05]); x = nx; z = nz; if (x > A - .2) break; } } b.em = 0; b.jit = .05;
    b.fgRun(false, () => { b.push().translate(.7, .06, -.35); b.color(.18, .18, .2); b.box(.5, .28, .3); b.color(.25, .26, .28); AT(b, -.1, .28, 0, () => b.box(.2, .1, .14)); b.color(.2, .16, .14); AT(b, .15, .28, 0, () => b.cyl(.07, .06, .5, 7)); b.pop(); });
    for (let i = 0; i < 7; i++) rockP(b, R.r(-A + .2, A - .2), .07, R.r(-.9, .9), R.r(.05, .13), [.2, .17, .17]);
    b.glow(0, .3, 0, 1.4, [1, .4, .1], .45, true); b.light(0, .35, 0, [1, .45, .15], 1.2, 2.6, .45); b.light(-.9, .3, -.3, [1, .4, .1], 0, 1, 0);
    b.emit(0, 60, [-A, .08, -.8, A, .2, .8], [.12, .75, 0], [1.5, 3.2], [.012, .024], [[1, .55, .15], [1, .75, .3]], .95); b.emit(5, 12, [.45, .5, -.5, .95, .6, -.2], [.05, .22, 0], [3, 6], [.1, .18], [.25, .22, .22], .35); ring(b, A); });

  reg('mountain', (b, o) => { W._themes.ice(b, o); });

  reg('rift', (b, o) => { const A = o.A, R = b.r, d = (b.def && b.def.domains) || [], dc = d.length ? DOM[String(d[0]).toLowerCase()] || DOM.colorless : [[.35, .75, 1], [.7, .5, 1], [.4, 1, .75], [1, .7, .4]][U.hstr(String((b.def && (b.def.id || b.def.name)) || 'x')) % 4];
    ground(b, A, (x, z) => .05 * fbm(x * 3, z * 3), (x, z, h) => { const k = .7 + h * 2; return [.1 * k + dc[0] * .06, .13 * k + dc[1] * .06, .18 * k + dc[2] * .06]; }, [.16, .2, .28]);
    for (let i = 0; i < 4; i++) pylonHex(b, -1.4 + i * .95 + R.r(-.1, .1), .06, R.r(-.6, -.2), R.r(.3, .5), .09, dc, .8);
    for (let i = 0; i < 6; i++) crystal(b, R.r(-A + .2, A - .2), .06, R.r(-.8, .85), R.r(.14, .34), R.r(.03, .07), dc, .6, R() * 3);
    b.push().translate(0, .06, .1); b.em = 1; b.color(dc); for (let i = 0; i < 20; i++) { const a = i / 20 * PI * 2; AT(b, M.cos(a) * .5, 0, M.sin(a) * .32, () => { b.rotY(-a); b.box(.12, .015, .02); }); } b.em = 0; b.pop();
    b.glow(0, .2, .1, 1, dc, .35, false); b.light(0, .4, .1, dc, .8, 2.4, .2); b.emit(4, 36, [-A, .05, -.9, A, .3, .9], [.6, .5, .3], [3, 6], [.014, .028], dc, .85); b.emit(1, 10, [-A, .1, -.8, A, .5, .8], [.2, 1, 0], [3, 5], [.014, .02], dc, .8); ring(b, A); });

  /* ---------------------------------------------------------------- Tisch: Rahmen, Flaeche, Inlays, Fackeln, Saeulen */
  W._buildTable = function (b, Ly, low) {
    const R = b.r, hw = Ly.W / 2, D = Ly.D, m = .34, top = -D, X0 = -hw - m, X1 = hw + m, Z0 = top - m, Z1 = m, ST = [.27, .29, .38], ST2 = [.36, .38, .48];
    // Korper (Seitenflaeche vorn sichtbar) + Stufe
    b.jit = .03; b.color(.16, .17, .24); AT(b, 0, -1.0, (Z0 + Z1) / 2, () => b.box(X1 - X0 + .3, 1.0, Z1 - Z0 + .3)); b.color(.11, .12, .18); AT(b, 0, -1.9, (Z0 + Z1) / 2, () => b.box(X1 - X0 - .3, .9, Z1 - Z0 - .3));
    // Flaeche
    b.kind = 3; b.fo = 1; b.jit = 0; b.c = [.15, .18, .27, 1]; const nx = 6, nz = 3; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const xa = lerpv(-hw, hw, i / nx), xb = lerpv(-hw, hw, (i + 1) / nx), za = lerpv(top, 0, j / nz), zb = lerpv(top, 0, (j + 1) / nz); b.quad([xa, 0, za], [xb, 0, za], [xb, 0, zb], [xa, 0, zb]); } b.kind = 0; b.fo = 0; b.jit = .04;
    // Rahmen (Stein), geschnitzte Kante, Noppen
    b.color(ST); AT(b, 0, -.05, top - m / 2, () => b.box(X1 - X0, .27, m)); AT(b, 0, -.05, m / 2, () => b.box(X1 - X0, .27, m)); AT(b, -hw - m / 2, -.05, top / 2, () => b.box(m, .27, D)); AT(b, hw + m / 2, -.05, top / 2, () => b.box(m, .27, D));
    b.color(ST2); AT(b, 0, .2, top - m * .78, () => b.box(X1 - X0 - .1, .04, m * .4)); AT(b, 0, .2, m * .78, () => b.box(X1 - X0 - .1, .04, m * .4)); AT(b, -hw - m * .78, .2, top / 2, () => b.box(m * .4, .04, D)); AT(b, hw + m * .78, .2, top / 2, () => b.box(m * .4, .04, D));
    b.em = .55; b.jit = 0; b.color(.95, .78, .4); const e = .012; AT(b, 0, .005, top - e, () => b.box(Ly.W, .02, .03)); AT(b, 0, .005, -.0 + e, () => b.box(Ly.W, .02, .03)); AT(b, -hw - e, .005, top / 2, () => b.box(.03, .02, D)); AT(b, hw + e, .005, top / 2, () => b.box(.03, .02, D)); b.jit = .04;
    b.color(.4, .85, .9); b.em = .7; for (let i = 0; i < 18; i++) { const x = lerpv(-hw, hw, (i + .5) / 18); AT(b, x, .235, top - m * .78, () => b.box(.06, .015, .03)); AT(b, x, .235, m * .78, () => b.box(.06, .015, .03)); } b.em = 0;
    // Lane-Sockel (Stein um die Dioramen) + Basis-Inlays
    b.color(.2, .21, .3); (Ly.bf || []).forEach(l => { const t = .08, h = .1; AT(b, l.x, 0, l.z - l.d / 2 - t / 2, () => b.box(l.w + .2, h, t)); AT(b, l.x, 0, l.z + l.d / 2 + t / 2, () => b.box(l.w + .2, h, t)); AT(b, l.x - l.w / 2 - t / 2, 0, l.z, () => b.box(t, h, l.d)); AT(b, l.x + l.w / 2 + t / 2, 0, l.z, () => b.box(t, h, l.d)); });
    (Ly.bases || []).forEach(p => { const c = p.me ? [.2, .42, .95] : [.95, .3, .24]; b.fo = 1; b.jit = 0; b.c = p.me ? [.09, .15, .3, 1] : [.27, .1, .1, 1]; b.em = .12; const x0 = p.x - p.w / 2, x1 = p.x + p.w / 2, z0 = p.z - p.d / 2, z1 = p.z + p.d / 2; b.quad([x0, .006, z0], [x1, .006, z0], [x1, .006, z1], [x0, .006, z1]); b.fo = 0;
      b.em = .8; b.color(c); const t = .014; AT(b, p.x, .008, z0, () => b.box(p.w, .01, t)); AT(b, p.x, .008, z1, () => b.box(p.w, .01, t)); AT(b, x0, .008, p.z, () => b.box(t, .01, p.d)); AT(b, x1, .008, p.z, () => b.box(t, .01, p.d)); b.em = 0; b.jit = .04;
      b.glow(p.x, .05, p.z, p.d * 1.3, c, .12, false); });
    // Fackeln an den vier Ecken (Fernseite zuerst) + Saeulen/Banner an den Seiten
    const cs = [[X0 + .17, top - m + .17], [X1 - .17, top - m + .17], [X0 + .17, m - .17], [X1 - .17, m - .17]];
    cs.forEach((p, i) => { b.fgRun(true, () => { b.push().translate(p[0], .2, p[1]); b.color(ST2); b.box(.3, .34, .3); b.color(.2, .21, .28); AT(b, 0, .34, 0, () => b.cyl(.15, .1, .1, 8)); b.color(.12, .1, .1); AT(b, 0, .44, 0, () => b.cyl(.13, .08, .06, 8)); b.glow(0, .56, 0, .62, [1, .62, .26], .8); b.glow(0, .52, 0, .3, [1, .85, .5], .9); b.emit(0, low ? 6 : 12, [-.05, .5, -.05, .05, .6, .05], [0, .5, 0], [1, 2.2], [.016, .03], [[1, .6, .2], [1, .8, .35]], .95);
      b.light(0, .75, 0, [1, .6, .28], i < 2 ? 1.15 : .9, 3.8, .45); b.pop(); }); });
    [[-1, [.25, .5, 1]], [1, [1, .3, .25]]].forEach(s => { const x = s[0] * (hw + m + .12), z = top * .55; b.fgRun(true, () => { b.push().translate(x, -.05, z); b.color(ST2); b.cyl(.13, .12, 1.7, 8); b.color(.3, .31, .4); AT(b, 0, 1.7, 0, () => b.cyl(.17, .13, .08, 8)); b.glow(0, 1.86, 0, .5, s[1], .6);
      b.color(s[1]); b.setSway(1.2, .6, 1.1); b.center(s[0] * 1, 1, 0); const w = .18; b.tri([-w, 1.58, .13], [w, 1.58, .13], [w, .8, .13]); b.tri([-w, 1.58, .13], [w, .8, .13], [0, .7, .13]); b.tri([-w, 1.58, .13], [0, .7, .13], [-w, .8, .13]); b.setSway(0); b.pop(); }); });
    // Staub / Funken ueber dem Tisch
    b.emit(2, low ? 22 : 50, [X0, .1, Z0, X1, 1.3, Z1], [.08, .04, .03], [6, 10], [.03, .06], [1, .9, .7], .3); b.emit(4, low ? 6 : 22, [X0, .15, Z0, X1, 1.1, Z1], [.03, .05, .02], [7, 12], [.012, .024], [[1, .92, .7], [.7, .85, 1]], .55); b.emit(1, low ? 6 : 14, [X0, .2, Z0, X1, .9, Z1], [.25, 1, 0], [3, 6], [.014, .022], [1, .9, .6], .7);
  };

  /* ---------------------------------------------------------------- Ambient: Voegel ueber dem Tisch (1 Actor je Schwarm = 1 Draw-Call) */
  W._ambient = function (Ly) {
    if (!Ly || W._birdActs) return; W._birdActs = [];
    const mk = n => W.mesh(b => { b.jit = 0; b.color(.14, .13, .17); for (let i = 0; i < n; i++) { b.push().translate(i * .22 - n * .1, (i % 2) * .05, (i % 3) * .14); b.box(.03, .018, .06); b.tri([-.01, .01, 0], [-.15, .03, -.03], [-.07, .01, .06]); b.tri([.01, .01, 0], [.15, .03, -.03], [.07, .01, .06]); b.pop(); } }, 5);
    [[3, 1.5, .58, 34, 0], [4, 2.0, .32, 47, 17]].forEach(c => {
      const act = W.addActor({ mesh: mk(c[0]), pos: [0, c[1], -Ly.D * c[2]], scl: 1, visible: false, radius: .1, update(dt, t) { const ph = ((t + c[4]) % c[3]) / c[3], run = ph < .55 ? ph / .55 : -1; const hw = Ly.W / 2 + 1.2; this.visible = run >= 0 && W.state.qn === 'high' && !(W._night && W._night());
        if (run < 0) return; this.pos[0] = -hw + run * 2 * hw; this.pos[1] = c[1] + M.sin(t * .6 + c[4]) * .12; this.pos[2] = -Ly.D * c[2] + M.sin(t * .35 + c[4]) * .25; this.yaw = M.PI / 2 + M.sin(t * .6) * .08; const fl = .55 + .45 * M.abs(M.sin(t * 7 + c[4])); this.scl[1] = fl; this.scl[0] = this.scl[2] = .75; } });
      W._birdActs.push(act); });
  };
  function lerpv(a, c, t) { return a + (c - a) * t; }
})(typeof window !== 'undefined' ? window : globalThis);
