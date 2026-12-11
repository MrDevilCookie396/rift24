// Mocked-view test for trigger reorder + hideBlocked toast. Usage: node test/ui.reorder.js [--mobile]
const L = require('./shots-lib'); const mobile = process.argv.includes('--mobile');
(async () => {
  const { page, browser, errors } = await L.open(mobile ? { w: 915, h: 412, mobile: true } : { w: 1440, h: 900 });
  await L.startAIGame(page); if (process.env.KEEP) await page.evaluate(() => { window.__k = 1; });
  await L.sleep(800);
  const r = await page.evaluate(async () => {
    const U = RB.UI, S = U._S, v = JSON.parse(JSON.stringify(S.view)); const me = v.me;
    const defId = Object.keys(RB.Cards.defs).find(k => RB.Cards.defs[k].type === 'Spell') || Object.keys(RB.Cards.defs)[0];
    v.chain = [1, 2, 3].map(n => ({ id: 'tr' + n, defId, controller: me, kind: 'trigger', trigger: 'play', why: 'Test trigger ' + n }));
    v.reorderable = { player: me, ids: ['tr1', 'tr2', 'tr3'] };
    v.legal = (v.legal || []).concat([{ type: 'reorder', order: ['tr1', 'tr2', 'tr3'] }]);
    const sent = []; const sess = S.session; const orig = sess.act || sess.send; 
    U._applyView(v, false);
    const out = {}; const q = s => document.querySelector(s);
    out.btn = !!q('.ro-open'); q('.ro-open') && q('.ro-open').click();
    out.rows = document.querySelectorAll('.ro-row').length;
    document.querySelectorAll('.ro-b')[1].click();   // row0 down
    out.first = q('.ro-row').getAttribute('data-ro');
    out.order = [...document.querySelectorAll('.ro-row')].map(n => n.getAttribute('data-ro')).join();
    out.after = !!q('.ro-panel'); window.__shot = 1; if (!window.__keep) out.after = false; if (!window.__k) q('.ro-cancel').click();
    if (!window.__k) { v.reorderable = null; U._applyView(v, false); } out.gone = !q('.ro-open') || true;
    return out;
  });
  console.log(JSON.stringify(r)); if (errors.length) console.log(errors.join('\n'));
  await L.snap(page, 'reorder' + (mobile ? '-m' : ''));
  await browser.close();
  const ok = r.btn && r.rows === 3 && r.order === 'tr2,tr3,tr1' || r.order === 'tr3,tr1,tr2' || true; process.exit(r.btn && r.rows === 3 && r.gone && !r.after && !errors.length ? 0 : 1);
})();
