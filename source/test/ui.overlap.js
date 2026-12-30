// Generic overlap audit: visible text labels / badges must not cover each other. node test/ui.overlap.js
const L = require('./shots-lib'), sleep = L.sleep;
const AUDIT = () => {
  const vis = e => { const s = getComputedStyle(e); if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity < .3) return false; const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
  const sel = '.pile-l,.pile-n,.bf-name,.bf-tag,.bf-tags>*,.flag,.bs,.bf-hid,.hid-lab,.sd-banner,.zlabel,.ntag,.bf-chip,.rc-total,.cnt,.pbadge,.lane-lbl,.zl,.mbadge,.bfc-pill,[class*="banner"],.rdy,.ctl-pill';
  const els = [...document.querySelectorAll(sel)].filter(vis).filter(e => !e.closest('.cw,.card,.hand,.fxlayer,.toast'));
  const out = [];
  for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
    const a = els[i], b = els[j]; if (a.contains(b) || b.contains(a)) continue;
    const r = a.getBoundingClientRect(), q = b.getBoundingClientRect();
    const ix = Math.min(r.right, q.right) - Math.max(r.left, q.left), iy = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top);
    if (ix > 3 && iy > 3) { const area = ix * iy, m = Math.min(r.width * r.height, q.width * q.height); if (area / m > .15) out.push((a.className + '').slice(0, 40) + ' «' + a.textContent.trim().slice(0, 14) + '» × ' + (b.className + '').slice(0, 40) + ' «' + b.textContent.trim().slice(0, 14) + '» ' + Math.round(100 * area / m) + '%'); }
  }
  return out;
};
(async () => {
  let fails = 0;
  for (const [w, h, mobile] of [[1440, 900, false], [1920, 1080, false], [915, 412, true], [740, 360, true]]) {
    const { page, browser } = await L.open({ w, h, mobile }); await L.startAIGame(page); await sleep(2500);
    for (const seat of ['top', 'seated']) {
      await page.evaluate(s => { try { RB.UI.setView && RB.UI.setView(s); } catch (e) {} }, seat);
      await sleep(600);
      const o = await page.evaluate(AUDIT);
      console.log((o.length ? 'FAIL ' : 'ok   ') + w + 'x' + h + ' ' + seat + ' overlaps ' + o.length + (o.length ? '\n   ' + o.slice(0, 12).join('\n   ') : ''));
      if (o.length) fails++;
      if (process.env.SHOT) await L.snap(page, 'overlap-' + w + '-' + seat);
    }
    await browser.close();
  }
  console.log(fails ? 'FAILURES ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);
})();
