#!/usr/bin/env node
// Listet Karten, deren Text Faehigkeits-Formulierungen enthaelt, die aber (ausser generischen Schluesselwoertern) keine define()-Implementierung haben.
//   node tools/unimplemented.js [--set unl] [--json]
const path = require('path'); const RB = require(path.join(__dirname, '../test/load')); const defs = RB.Cards.defs;
const args = process.argv.slice(2), setF = args.indexOf('--set') >= 0 ? args[args.indexOf('--set') + 1].toLowerCase() : null;
const KW = ['Accelerate', 'Action', 'Reaction', 'Add', 'Assault', 'Backline', 'Deathknell', 'Deflect', 'Ganking', 'Hidden', 'Legion', 'Shield', 'Tank', 'Temporary', 'Vision', 'Weaponmaster', 'Quick-Draw', 'Equip', 'Repeat', 'Level', 'Ambush', 'Hunt', 'Mighty', 'Predict', 'Flow', 'Empower', 'Show Off', 'Stun', 'Buff', 'Recall'];
const ABILITY = /\b(when|whenever|while|at the start|at the end|each|if|for each|as you play|instead|you may|can't|cannot|more|less|get|gets|gain|gains|have|has|deal|draw|kill|play|return|ready|exhaust|channel|recycle|score|move|give|choose|discard|banish|heal|attach|reveal|look|take|spend|pay|reduce|cost|costs|become|copy|create|other|your|opponent)\b|\+\d|-\d|\[[TX0-9]\]|:/i;
// Zeilen, die nur aus Schluesselwoertern/Reminder-Text bestehen, entfernen
function stripped(t) {
  return (t || '').split('\n').map(l => l.replace(/\([^)]*\)/g, '').replace(/\[[^\]]*\]/g, m => (KW.some(k => m.indexOf(k) === 1) ? '' : m)).replace(/[,.\s]+/g, ' ').trim()).filter(Boolean).join('\n');
}
const BASE = new Set(['id', 'code', 'name', 'type', 'supertypes', 'domains', 'energy', 'power', 'might', 'tags', 'rarity', 'text', 'imageUrl', 'confidence', 'keywords', 'set', 'textDe', 'todo', 'test', 'accelerate', 'hidden']);
const out = [];
for (const d of Object.values(defs)) {
  if (!d.code || d.test) continue; if (setF && d.set.toLowerCase() !== setF) continue;
  const t = stripped(d.text); if (!t || !ABILITY.test(t)) continue;
  const impl = Object.keys(d).filter(k => !BASE.has(k) && !/^_/.test(k) && d[k] !== undefined && d[k] !== null && d[k] !== false && !(Array.isArray(d[k]) && !d[k].length));
  if (impl.length && !d.todo) continue;
  out.push({ code: d.code, name: d.name, type: d.type, todo: !!d.todo, text: (d.text || '').replace(/\n/g, ' / '), rest: t.replace(/\n/g, ' / ') });
}
if (args.indexOf('--json') >= 0) console.log(JSON.stringify(out, null, 1));
else { for (const o of out) console.log(o.code + ' ' + o.name + ' [' + o.type + (o.todo ? ', TODO' : '') + '] ' + o.rest); console.log(out.length + ' cards'); }
