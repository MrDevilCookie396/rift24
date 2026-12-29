/* motion.js - winziger Motion-Helfer (RB.Motion): Feder-Keyframes (WAAPI), unterbrechbares FLIP, Zahlen-Ticker, Status-Pill.
   Alles ohne Abhaengigkeiten; respektiert Effects-Einstellung (html.fx-aus) und prefers-reduced-motion. Wird von ui.js nur defensiv benutzt. */
(function () {
  const RB = window.RB = window.RB || {};
  const mq = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  const off = () => mq.matches || document.documentElement.classList.contains('fx-aus');
  // gedaempfte Feder x(t) -> 0..1 (Overshoot je nach damping), abgetastet zu Keyframe-Offsets; Ergebnis wird gecached
  const cache = {};
  function springSamples(stiff, damp, n) {
    const key = stiff + '/' + damp + '/' + n; if (cache[key]) return cache[key];
    const out = [], w = Math.sqrt(stiff), z = damp / (2 * w), dur = 6 / (Math.max(.2, z) * w);   // Einschwingzeit ~ 6 Zeitkonstanten
    for (let i = 0; i <= n; i++) {
      const t = i / n * dur; let x;
      if (z < 1) { const wd = w * Math.sqrt(1 - z * z); x = 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + z * w / wd * Math.sin(wd * t)); }
      else x = 1 - Math.exp(-w * t) * (1 + w * t);
      out.push(i === n ? 1 : x);
    }
    return cache[key] = { v: out, ms: Math.round(dur * 1000) };
  }
  const PRESET = { snappy: [420, 30], soft: [180, 22], bouncy: [300, 17] };
  /* spring(el, {x,y,s,o} from -> to) ; Rueckgabe Animation. Unterbrechbar: startet immer vom AKTUELLEN gerenderten Zustand, wenn from fehlt. */
  function spring(el, from, to, o) {
    o = o || {}; if (!el || !el.animate) return null;
    const pr = PRESET[o.preset || 'soft'], sm = springSamples(o.stiff || pr[0], o.damp || pr[1], 28), tf = (s, k) => 'translate(' + (s.x || 0) * k + 'px,' + (s.y || 0) * k + 'px) scale(' + (s.s == null ? 1 : s.s) + ')';
    const live = el.getAnimations ? el.getAnimations().filter(a => a.__spring) : []; let cur = from;
    if (!cur) { const m = new DOMMatrixReadOnly(getComputedStyle(el).transform); cur = { x: m.e, y: m.f, s: Math.hypot(m.a, m.b) || 1 }; }   // Retargeting: aktueller Wert
    live.forEach(a => a.cancel());
    if (off()) return null;
    const mix = (a, b, k) => ({ x: (a.x || 0) + ((b.x || 0) - (a.x || 0)) * k, y: (a.y || 0) + ((b.y || 0) - (a.y || 0)) * k, s: (a.s == null ? 1 : a.s) + ((b.s == null ? 1 : b.s) - (a.s == null ? 1 : a.s)) * k });
    const kf = sm.v.map(k => { const m = mix(cur, to, k); return { transform: tf(m, 1), offset: undefined }; });
    kf.forEach((f, i) => { f.offset = i / (kf.length - 1); });
    const a = el.animate(kf, { duration: Math.min(o.max || 700, sm.ms), fill: 'none', easing: 'linear' }); a.__spring = 1; return a;
  }
  /* flip(el, firstRect, opts): bewegt el per Feder von firstRect zur aktuellen Position (nur transform, keine Layout-Kosten) */
  function flip(el, first, o) {
    if (!el || off()) return null; const last = el.getBoundingClientRect(); const dx = first.left - last.left, dy = first.top - last.top; if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return null;
    return spring(el, { x: dx, y: dy, s: 1 }, { x: 0, y: 0, s: 1 }, o);
  }
  /* tick(el, value): Zahl weich nachlaufen lassen (rAF, 280ms, ease-out); unterbrechbar: neues Ziel startet vom angezeigten Wert */
  function tick(el, to, o) {
    if (!el) return; const dur = (o && o.ms) || 280; to = +to; const from = el.__tv != null ? el.__tv : parseFloat(el.textContent);
    if (el.__tr) { cancelAnimationFrame(el.__tr); el.__tr = 0; }
    if (off() || !isFinite(from) || from === to || document.hidden) { el.textContent = String(to); el.__tv = to; return; }
    const t0 = performance.now(), fmt = (o && o.fmt) || (v => String(Math.round(v)));
    const step = t => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.__tv = from + (to - from) * e; el.textContent = fmt(el.__tv); if (k < 1) el.__tr = requestAnimationFrame(step); else { el.__tr = 0; el.__tv = to; el.textContent = fmt(to); } };
    el.__tr = requestAnimationFrame(step);
  }
  /* status(text): ruhige Pill fuer Systemhinweise (Szenenqualitaet, Verbindung ...) - immer nur EINE, ersetzt die vorige */
  function status(text, ms) {
    let p = document.querySelector('.statuspill'); if (p) { clearTimeout(p.__t); p.remove(); }
    p = document.createElement('div'); p.className = 'statuspill'; p.setAttribute('role', 'status'); p.textContent = text; document.body.appendChild(p);
    p.__t = setTimeout(() => { p.classList.add('out'); setTimeout(() => p.remove(), 420); }, ms || 6000); return p;
  }
  // one timing scale / easing family / colour meaning, used by ui.js and fxstory.js (CSS twins: --m-* / --c-* in motion.css)
  const T = { fast: 160, base: 280, slow: 520 };
  const E = { out: 'cubic-bezier(.2,.8,.3,1)', spring: 'cubic-bezier(.34,1.38,.5,1)', io: 'cubic-bezier(.45,0,.25,1)' };
  const C = { dmg: [255, 90, 77], buff: [111, 240, 160], banish: [184, 107, 255], move: [92, 184, 255], res: [255, 211, 90] };
  RB.Motion = { spring, flip, tick, status, off, springSamples, T, E, C };
})();
