// Baut dist/riftbound.html aus src/ (Reihenfolge: src/ORDER.txt, neue Dateien dort eintragen)
const fs = require('fs'), path = require('path');
const S = f => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
let t = S('template.html');
const extraCss = fs.readdirSync(path.join(__dirname, 'src')).filter(f => f.endsWith('.css') && f !== 'style.css').sort();
t = t.replace('<!--CSS-->', () => [S('style.css')].concat(extraCss.map(f => '\n/* ===== ' + f + ' ===== */\n' + S(f))).join(''));
for (const f of S('ORDER.txt').split('\n').filter(Boolean)) {
  if (t.indexOf('<!--JS:' + f + '-->') < 0) { console.error('FEHLER: Platzhalter <!--JS:' + f + '--> fehlt im Template'); process.exit(1); }
  let src = S(f);
  if (f === 'models.data.js') { try { const pk = require('./tools/models-pack').pack(); src = src.replace('/*@MODELS@*/null', () => JSON.stringify(pk)); console.log('models:', Object.keys(pk.models).join(','), (JSON.stringify(pk).length / 1024).toFixed(0) + ' KB'); } catch (e) { console.warn('models skipped:', e.message); } }
  const code = ('\n// ===== ' + f + ' =====\n' + src).replace(/<\/script/gi, '<\\/script');
  t = t.replace('<!--JS:' + f + '-->', () => '<script>' + code + '</script>');
}
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist', 'riftbound.html'), t);
console.log('dist/riftbound.html', (t.length / 1024).toFixed(1) + ' KB');
