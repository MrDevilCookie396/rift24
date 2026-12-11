// Screenshots je Kameramodus (Top/Tilted/Seated) bei 1440x900 und 915x412 -> test/out/view-*.png
const L = require('./shots-lib'), path = require('path'), fs = require('fs');
(async () => {
  fs.mkdirSync(path.resolve(__dirname, 'out'), { recursive: true });
  for (const [w, h, mob] of [[1440, 900, false], [915, 412, true]]) {
    const { page, browser, errors } = await L.open({ w, h, mobile: mob });
    await L.startAIGame(page, 'ahri' in {} ? null : undefined);
    for (let i = 0; i < 25; i++) await L.botStep(page);   // ein paar Karten auf das Brett bringen
    for (const m of ['top', 'tilted', 'seated']) {
      await page.evaluate(m => RB.TiltView.set(m), m); await L.sleep(1800);
      await page.screenshot({ path: path.resolve(__dirname, 'out/view-' + w + 'x' + h + '-' + m + '.png') });
    }
    console.log(w + 'x' + h, 'errors:', errors.length ? errors.slice(0, 3) : 'none'); await browser.close();
  }
})();
