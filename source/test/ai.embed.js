// Netzgewichte in src/ai.js eintragen: node test/ai.embed.js <weights.json>
const fs = require('fs'), p = __dirname + '/../src/ai.js';
const net = fs.readFileSync(process.argv[2], 'utf8').trim();
let s = fs.readFileSync(p, 'utf8');
const line = '  AI.NET = ' + net + ';   // NET-WEIGHTS\n';
s = /^  AI\.NET = .*\/\/ NET-WEIGHTS\n/m.test(s) ? s.replace(/^  AI\.NET = .*\/\/ NET-WEIGHTS\n/m, () => line) : s.replace('  const XP = AI.xp', () => line + '  const XP = AI.xp');
fs.writeFileSync(p, s); console.log('embedded', net.length, 'bytes');
