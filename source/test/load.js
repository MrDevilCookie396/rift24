// Lädt Engine + Karten + KI in Node (ohne UI). Nutzung: require('./load') -> RB
const fs = require('fs'), path = require('path');
const SKIP = /^(images|audio|scenes|ui|mobile|expert|table3d|motion)\.js$/;
for (const f of fs.readFileSync(path.join(__dirname, '../src/ORDER.txt'), 'utf8').split('\n').filter(Boolean))
  if (!SKIP.test(f)) require(path.join(__dirname, '../src', f));
module.exports = globalThis.RB;
