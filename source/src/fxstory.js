// Effect storytelling (cosmetic only): turns engine events into "who did what to whom, and why that number".
// Damage (tally -> shot -> impact -> lethal crack), combat totals, stat chips into the Might badge, resource/score chips, heal/slash/vortex/return signatures.
// Everything lives in the .fx layer (pointer-events: none) and never touches game DOM. ui.js supplies the helpers: RB.FxStory.create(ctx).
(function (root) {
'use strict';
const RB = root.RB = root.RB || {};
RB.FxStory = { create(X) {
  const { S, h, EFX } = X;
  const CAP = 1600;                                   // ms: one story never runs longer (normal speed)
  const ctr = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  const rectAt = (x, y, w, hh) => ({ left: x - (w || 0) / 2, top: y - (hh || 0) / 2, width: w || 0, height: hh || 0 });
  const low = () => S.fx === 'aus';                   // Low graphics: numbers only
  const still = () => !S.fxOn;                        // reduced motion: numbers, nothing moves
  const plain = () => low() || still();
  const later = (fn, ms) => { (S.rcT = S.rcT || []).push(setTimeout(() => { try { fn(); } catch (e) { S.fxErr = e; } }, Math.max(0, ms))); };
  const anim = (el, kf, o) => X.track(el.animate(kf, Object.assign({ fill: 'both', easing: 'cubic-bezier(.2,.8,.3,1)' }, o)));
  const node = (cls, text, x, y) => { const n = h('div', { class: 'fxs ' + cls }, text == null ? null : String(text)); n.style.left = x + 'px'; n.style.top = y + 'px'; return n; };
  const T = (dx, dy, k) => 'translate(-50%,-50%) translate(' + dx + 'px,' + dy + 'px) scale(' + k + ')';
  // element that exists from `at` to `at+dur`
  function show(n, at, dur, kf) {
    const R = X.r3 && X.r3(); if (R) { const x = parseFloat(n.style.left), y = parseFloat(n.style.top);
      if (/fxs-(slash|vortex|return|crack)/.test(n.className)) R.mark(n.className, { left: x - parseFloat(n.style.width) / 2, top: y - parseFloat(n.style.height) / 2, width: parseFloat(n.style.width), height: parseFloat(n.style.height) }, at, dur);
      else if (n.textContent) R.label(n.textContent, n.className, x, y, at, dur);
      return n; }
    later(() => { if (!S.el.fx) return; S.el.fx.appendChild(n);
      anim(n, plain() || !kf ? [{ opacity: 1, transform: T(0, 0, 1) }, { opacity: 1, transform: T(0, 0, 1), offset: .8 }, { opacity: 0, transform: T(0, 0, 1) }] : kf, { duration: dur }).addEventListener('finish', () => n.remove()); }, at);
    return n;
  }
  // chip pops at `from` and flies into `to`; onArrive runs when it lands
  function chip(cls, text, from, to, at, fly, onArrive) {
    const a = ctr(from), b = ctr(to);
    { const R = X.r3 && X.r3(); if (R && !plain()) { R.chip('fxs-chip ' + cls, String(text), from, to, at, fly, onArrive); return; } }
    if (plain()) { if (onArrive) later(onArrive, at); show(node('fxs-chip ' + cls, text, b.x, b.y - 18), at, 700); return; }
    const dx = b.x - a.x, dy = b.y - a.y;
    show(node('fxs-chip ' + cls, text, a.x, a.y), at, fly, [{ opacity: 0, transform: T(0, 0, .3) }, { opacity: 1, transform: T(0, -10, 1.35), offset: .22 }, { opacity: 1, transform: T(0, -14, 1.1), offset: .45 }, { opacity: 1, transform: T(dx, dy, .7) }]);
    if (onArrive) later(onArrive, at + fly);
  }
  function counter(cls, value, x, y, at) {
    const n = node('fxs-counter ' + cls, value, x, y); n.setAttribute('data-n', String(value));
    const R = X.r3 && X.r3();
    if (R) { const c3 = R.counter(n.className, value, x, y, at); return { el: n, val: value, add(v) { this.set(this.val + v); }, set(v) { this.val = v; n.setAttribute('data-n', String(v)); c3.set(v); }, close(t) { c3.close(t); } }; }
    later(() => { if (!S.el.fx) return; S.el.fx.appendChild(n); if (!plain()) anim(n, [{ opacity: 0, transform: T(0, 0, .4) }, { opacity: 1, transform: T(0, 0, 1) }], { duration: 160 }); else n.style.transform = T(0, 0, 1); }, at);
    return {
      el: n, val: value,
      add(v) { this.val += v; this.set(this.val); },
      set(v) { this.val = v; n.textContent = String(v); n.setAttribute('data-n', String(v)); if (!plain() && n.isConnected) anim(n, [{ scale: '1.35' }, { scale: '1' }], { duration: 160, fill: 'none' }); },
      close(t) { later(() => { if (!n.isConnected) return; const a = anim(n, [{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }); a.addEventListener('finish', () => n.remove()); }, t); }
    };
  }
  const speed = opp => { const q = S.vq.length; return (opp ? Math.max(.65, Math.min(1.1, X.kk())) : 1) * (q > 3 ? .4 : q > 1 ? .65 : 1); };

  /* ---------------- damage ---------------- */
  // why is it this number? -> list of parts {n, text, rect}
  function parts(e, c) {
    const out = [], src = e.sourceId != null ? c.rectOf(e.sourceId) : null;
    const defId = c.defOf(e.sourceId) || e.sourceDefId, txt = defId ? String(X.ci(defId).text || '') : '';
    const base = e.base != null ? e.base : e.amount;
    if (e.tally) {
      const t = e.tally, ids = t.ids || [], per = t.per || 1;
      if (ids.length) ids.slice(0, 6).forEach(id => out.push({ n: per, text: '+' + per, rect: c.rectOf(id) || src }));
      else for (let i = 0; i < Math.min(t.count || 0, 6); i++) out.push({ n: per, text: '+' + per + (t.label ? ' ' + t.label : ''), rect: (t.from && c.pile(t.from, e.player)) || src });
    }
    if (!out.length && /equal to (my|its|their|that unit'?s|our) (\[)?(Might|Mights|Shield|Assault)/i.test(txt) && base > 0) {
      const from = c.mightSource(e, base);
      out.push({ n: base, text: base + (/Shield\]? /i.test(txt) ? ' Shield' : /Assault\]? /i.test(txt) ? ' Assault' : ' Might'), rect: (from && c.rectOf(from)) || src, from });
    }
    const bon = (e.bonusParts || []).slice(), cardBonus = e.cardBonus || 0, fromTally = e.tally && e.tally.isBonus;
    if (bon.length || (cardBonus && !fromTally)) {
      if (!out.length) out.push({ n: base, text: base + ' base', rect: src });
      bon.forEach(b => out.push({ n: b.n, text: '+' + b.n + ' Bonus', rect: c.rectOf(b.id) || src, bonus: true }));
      if (cardBonus && !fromTally) out.push({ n: cardBonus, text: '+' + cardBonus + ' Bonus', rect: src, bonus: true });
    } else if (out.length && fromTally) out.unshift({ n: base, text: base + ' base', rect: src });
    if (e.mult && e.mult !== 1) { if (!out.length) out.push({ n: base, text: base + ' base', rect: src }); out.push({ mult: e.mult, text: '×' + e.mult, rect: c.rectOf((e.targetIds || [])[0]) || src }); }
    return out;
  }
  // plan(damageEvents, c) -> { dur, play(delay), hit:{targetId: ms}, ids }
  function planDamage(evs, c) {
    const items = []; let t = 0, prevSrc = null;
    evs.slice(0, 10).forEach(e => {
      const tid = (e.targetIds || [])[0], tr = tid && c.rectOf(tid); if (!tr || !e.amount) return;
      const ps = parts(e, c), fan = prevSrc === e.sourceId && !ps.length;
      const it = { e, tid, tr, ps, lethal: c.lethal(tid), at: fan && items.length ? items[items.length - 1].at + 90 : t };
      it.shot = it.at + (ps.length && !plain() ? 60 + (ps.length - 1) * 160 + 280 + 120 : 0);
      it.hit = it.shot + (plain() ? 0 : 220);
      items.push(it); t = it.hit + 100; prevSrc = e.sourceId;
    });
    if (!items.length) return null;
    const total = Math.max.apply(null, items.map(i => i.hit)) + 420;
    const s = Math.min(c.speed, CAP / total);
    const hit = {}; items.forEach(i => { hit[i.tid] = Math.max(hit[i.tid] || 0, i.hit * s); });
    return { dur: total * s, hit, items, play(d) {
      items.forEach(it => {
        const e = it.e, at = d + it.at * s, hitAt = d + it.hit * s, to = ctr(it.tr);
        const mightFrom = it.ps.length && it.ps[0].from;                       // "equal to its Might": the unit that hits is the source
        const own = e.sourceId != null && e.sourceId !== it.tid ? c.rectOf(e.sourceId) : null;
        const sr = (mightFrom && c.rectOf(mightFrom)) || own || c.stage();
        const sdef = c.defOf(e.sourceId) || e.sourceDefId, col = sdef ? X.defRgb(sdef) : [255, 170, 90];
        if (it.ps.length && !plain()) {
          const bx = sr.left + sr.width / 2, by = Math.max(30, sr.top - 8);
          const ctn = counter('fxs-dmgtally', 0, bx, by, at); ctn.el.setAttribute('data-tid', it.tid);
          it.ps.forEach((p, i) => chip('plus' + (p.bonus || p.mult ? ' bonus' : ''), p.text, p.rect || sr, rectAt(bx, by), at + (60 + i * 160) * s, 280 * s, () => { if (p.mult) ctn.set(ctn.val * p.mult); else ctn.add(p.n); X.sfx('trigger', 0, {}); }));
          later(() => { if (ctn.val !== e.amount) ctn.set(e.amount); }, d + (it.shot - 100) * s);   // prevention etc.: the counter always ends on the real amount
          ctn.close(d + it.hit * s);
        }
        if (!plain()) {
          if (e.sourceId != null && !(X.r3 && X.r3())) { const orbA = ctr(sr); const o = node('fxs-orb', '', orbA.x, orbA.y); o.style.setProperty('--fxc', 'rgb(' + col + ')');
            show(o, d + it.shot * s, (it.hit - it.shot) * s, [{ opacity: 0, transform: T(0, 0, .5) }, { opacity: 1, transform: T((to.x - orbA.x) * .3, (to.y - orbA.y) * .3 - 26, 1.2), offset: .35 }, { opacity: 1, transform: T(to.x - orbA.x, to.y - orbA.y, 1) }]); }
          EFX.projectile(ctr(sr), to, col, { delay: d + it.shot * s, dur: (it.hit - it.shot) * s, size: 10 });
          X.burstAt(it.tr, { n: 14, color: col, speed: 3.8, g: .1, life: 26, size: 2.4 }, hitAt);
          EFX.impact(to.x, to.y, col, { delay: hitAt, big: e.amount >= 3 || it.lethal });
          if (sdef) EFX.flavor(X.domOf(sdef), to.x, to.y, { delay: hitAt, big: e.amount >= 3 });
        }
        number(e.amount, it.tr, hitAt, it.lethal);
        later(() => { const el = c.cur[it.tid]; if (el && !plain()) X.hitFx(el, 0, false); X.sfx('damage', 0, { pan: X.panX(it.tr), intensity: X.dmgIntensity(e.amount) }); }, hitAt);
      });
    } };
  }
  function number(amount, rect, at, lethal) {
    const x = rect.left + rect.width / 2, y = rect.top + rect.height * .3;
    later(() => {
      if (!S.el.fx) return;
      if (plain()) { const n = node('fxf dmg dmgnum' + (lethal ? ' lethal' : ''), '-' + amount, x, y); show(n, 0, 700); return; }
      X.floatText('-' + amount, 'dmg' + (lethal ? ' lethal' : ''), rect, 0, amount >= 3 || lethal);
      if (lethal) { const c = node('fxs-crack', null, x, rect.top + rect.height / 2); c.style.width = rect.width + 'px'; c.style.height = rect.height + 'px';
        c.innerHTML = '<svg viewBox="0 0 100 140" preserveAspectRatio="none"><path d="M52 0 L44 34 L60 52 L40 78 L56 96 L46 140 M44 34 L14 46 M60 52 L92 40 M40 78 L8 96 M56 96 L90 112"/></svg>';
        show(c, 0, 560, [{ opacity: 0, transform: T(0, 0, .8) }, { opacity: 1, transform: T(0, 0, 1.06), offset: .12 }, { opacity: 1, transform: T(0, 0, 1), offset: .7 }, { opacity: 0, transform: T(0, 0, 1) }]); }
    }, at);
  }

  /* ---------------- combat: both sides tally their Might, then the clash ---------------- */
  function planTally(ev, c) {
    const sides = (ev.sides || []).map(sd => ({ player: sd.player, total: sd.total, units: (sd.units || []).filter(u => c.rectOf(u.id)) }));
    const n = Math.max(1, ...sides.map(sd => sd.units.length));
    const dur = plain() ? 400 : (60 + (n - 1) * 110 + 260 + 100) * c.speed;
    let ctns = [];
    return { dur, play(d, avail, endAt) {
      const s = plain() ? 1 : Math.min(c.speed, avail / (dur / c.speed)), br = c.bfRect(ev.to);
      // each counter sits next to its own units, on the side facing the enemy; the two never overlap
      const pos = sides.map(sd => { const mine = sd.player === c.me, rs = sd.units.map(u => c.rectOf(u.id)), avg = f => rs.reduce((a, r) => a + f(r), 0) / rs.length;
        return rs.length ? { x: avg(r => r.left + r.width / 2), y: avg(r => r.top + r.height / 2) + (mine ? -1 : 1) * avg(r => r.height) * .72 } : { x: br.left + br.width / 2, y: br.top + br.height * (mine ? .7 : .3) }; });
      const gap = Math.max(72, window.innerHeight * .11);
      if (pos.length === 2 && Math.abs(pos[0].y - pos[1].y) < gap && Math.abs(pos[0].x - pos[1].x) < gap) { const top = sides[0].player === c.me ? 1 : 0, mid = (pos[0].y + pos[1].y) / 2; pos[top].y = mid - gap / 2; pos[1 - top].y = mid + gap / 2; }
      ctns = sides.map((sd, k) => {
        const mine = sd.player === c.me, x = pos[k].x, y = pos[k].y;
        const ctn = counter('fxs-total ' + (mine ? 'me' : 'opp'), plain() ? sd.total : 0, x, y, d); ctn.el.setAttribute('data-p', String(sd.player));
        if (!plain()) {
          sd.units.slice(0, 8).forEach((u, i) => chip('plus might', '+' + u.might, c.rectOf(u.id), rectAt(x, y), d + (60 + i * 110) * s, 260 * s, () => { ctn.add(u.might); X.sfx('trigger', 0, {}); }));
          later(() => { if (ctn.val !== sd.total) ctn.set(sd.total); }, d + (60 + (n - 1) * 110 + 280) * s);
        }
        ctn.close(endAt);   // gone before the damage numbers need the space
        return { ctn, sd };
      });
    }, win(at, winner) { later(() => ctns.forEach(o => o.ctn.el.classList.add(o.sd.player === winner ? 'win' : 'lose')), at); } };
  }

  /* ---------------- buffs / debuffs / keywords ---------------- */
  function planStats(evs, c) {
    const list = evs.filter(e => e.delta && c.cur[e.cardId] && c.wasThere(e.cardId) && (e.stat === 'might' || !/^Ended:/.test(e.reason || ''))).slice(0, 6);
    if (!list.length) return null;
    const s = c.speed, dur = plain() ? 300 : Math.min(CAP, (list.length - 1) * 110 + 720) * s;
    return { dur, play(d) {
      list.forEach((e, i) => {
        const el = c.cur[e.cardId], tr = el.getBoundingClientRect(); if (!tr.width) return;
        const badge = el.querySelector('.mbadge'), br = (e.stat === 'might' && badge && badge.getBoundingClientRect()) || null;
        const to = br && br.width ? br : rectAt(tr.left + tr.width * (e.stat === 'might' ? .85 : .5), tr.top + tr.height * (e.stat === 'might' ? .1 : .55));
        const up = e.delta > 0, sr = e.sourceId != null && e.sourceId !== e.cardId && c.rectOf(e.sourceId);
        const from = sr || rectAt(to.left + to.width / 2, to.top + (up ? 70 : -70));
        const label = e.stat === 'might' ? (up ? '+' : '') + e.delta + ' Might' : (up ? '+ ' : '− ') + e.stat + (Math.abs(e.delta) > 1 ? ' ' + Math.abs(e.delta) : '');
        const at = d + i * 110 * s; let tick = null;
        if (e.stat === 'might') { const p = ctr(to); tick = counter('fxs-badge', e.from, p.x, p.y, at); tick.el.setAttribute('data-card', e.cardId); tick.close(at + 560 * s); }
        chip((e.stat === 'might' ? 'stat ' : 'kw ') + (up ? 'up' : 'down'), label, from, to, at, 320 * s, () => {
          if (tick) { tick.el.classList.add(up ? 'up' : 'down'); tick.set(e.to); }
          if (!plain()) { X.hitFx(el, 0, true); if (up && X.fxFull()) EFX.rise(tr, [120, 240, 150], {}); }
        });
      });
    } };
  }

  /* ---------------- signatures ---------------- */
  function heal(rect, amount, at) {
    // green = buff / heal
    chip('heal', '+' + amount, rectAt(rect.left + rect.width / 2, rect.top + rect.height * .75), rectAt(rect.left + rect.width / 2, rect.top + rect.height * .3), at, 520);
    if (!plain()) for (let i = 0; i < (X.fxFull() ? 14 : 6); i++) EFX.part(rect.left + Math.random() * rect.width, rect.top + rect.height * (.35 + Math.random() * .65), { shape: '+', c: [110, 255, 150], r: 3 + Math.random() * 3, vx: (Math.random() - .5) * .4, vy: -.5 - Math.random(), g: -.005, life: 800 }, at);
  }
  function mark(cls, rect, at, dur, kf) { if (plain() || !rect) return; const n = node(cls, null, rect.left + rect.width / 2, rect.top + rect.height / 2); n.style.width = rect.width + 'px'; n.style.height = rect.height + 'px'; show(n, at, dur, kf); }
  const slash = (rect, at) => mark('fxs-slash', rect, at, 520, [{ opacity: 0, transform: T(-rect.width * .5, -rect.height * .4, .2) }, { opacity: 1, transform: T(0, 0, 1.15), offset: .25 }, { opacity: 1, transform: T(0, 0, 1.15), offset: .65 }, { opacity: 0, transform: T(0, 0, 1.25) }]);
  const vortex = (rect, at) => mark('fxs-vortex', rect, at, 900, [{ opacity: 0, transform: T(0, 0, 1.5) + ' rotate(0deg)' }, { opacity: 1, transform: T(0, 0, 1) + ' rotate(220deg)', offset: .35 }, { opacity: 0, transform: T(0, 0, .05) + ' rotate(720deg)' }]);
  const bounce = (rect, at) => mark('fxs-return', rect, at, 640, [{ opacity: 0, transform: T(0, 0, 1) }, { opacity: 1, transform: T(0, -14, 1.08), offset: .4 }, { opacity: 0, transform: T(0, -46, 1.12) }]);

  return { planDamage, planTally, planStats, chip, heal, slash, vortex, bounce, number, plain, speed, rectAt };
} };
})(typeof window !== 'undefined' ? window : globalThis);
