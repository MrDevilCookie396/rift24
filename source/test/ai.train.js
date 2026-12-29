// Trainiert das kleine Bewertungsnetz (eine verdeckte Schicht): node test/ai.train.js <out.json> <data.jsonl...> ; HID=24 EPOCHS=12
const fs = require('fs');
const out = process.argv[2], rows = [];
for (const f of process.argv.slice(3)) for (const l of fs.readFileSync(f, 'utf8').split('\n')) if (l) rows.push(JSON.parse(l));
const n = rows[0][2].length, H = +(process.env.HID || 24), EPOCHS = +(process.env.EPOCHS || 14), WD = +(process.env.WD || 3e-4);
let r = 7; const rnd = () => (r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const train = rows.filter(x => x[0] % 10 !== 9), val = rows.filter(x => x[0] % 10 === 9);
// Netz: z = sum(v_j * tanh(W_j x + b_j)) + u.x + c   (linearer Pfad + verdeckte Schicht)
const P = H * (n + 1) + H + n + 1, w = new Float64Array(P), m = new Float64Array(P), v = new Float64Array(P), g = new Float64Array(P);
for (let j = 0; j < H; j++) { for (let i = 0; i < n; i++) w[j * (n + 1) + i] = (rnd() - 0.5) * 0.4; w[H * (n + 1) + j] = (rnd() - 0.5) * 0.4; }
const h = new Float64Array(H), OV = H * (n + 1), OU = OV + H;
function forward(x) {
  let z = w[P - 1]; for (let i = 0; i < n; i++) z += w[OU + i] * x[i];
  for (let j = 0; j < H; j++) { const o = j * (n + 1); let a = w[o + n]; for (let i = 0; i < n; i++) a += w[o + i] * x[i]; h[j] = Math.tanh(a); z += w[OV + j] * h[j]; }
  return 1 / (1 + Math.exp(-z));
}
const loss = set => { let l = 0, acc = 0; for (const [, y, x] of set) { const p = forward(x); l -= y ? Math.log(p + 1e-9) : Math.log(1 - p + 1e-9); acc += (p > 0.5) === !!y; } return (l / set.length).toFixed(4) + ' acc ' + (acc / set.length).toFixed(3); };
let t = 0, best = Infinity, bestW = null; const B = 64, LR = +(process.env.LR || 0.004);
for (let ep = 0; ep < EPOCHS; ep++) {
  for (let i = train.length - 1; i > 0; i--) { const j = rnd() * (i + 1) | 0; const x = train[i]; train[i] = train[j]; train[j] = x; }
  for (let s = 0; s + B <= train.length; s += B) {
    g.fill(0);
    for (let k = s; k < s + B; k++) {
      const [, y, x] = train[k], d = (forward(x) - y) / B;
      g[P - 1] += d; for (let i = 0; i < n; i++) g[OU + i] += d * x[i];
      for (let j = 0; j < H; j++) { const o = j * (n + 1), dj = d * w[OV + j] * (1 - h[j] * h[j]); g[OV + j] += d * h[j]; g[o + n] += dj; for (let i = 0; i < n; i++) g[o + i] += dj * x[i]; }
    }
    t++; const lr = LR * Math.pow(0.85, ep), c1 = 1 - Math.pow(0.9, t), c2 = 1 - Math.pow(0.999, t);
    for (let i = 0; i < P; i++) { m[i] = 0.9 * m[i] + 0.1 * g[i]; v[i] = 0.999 * v[i] + 0.001 * g[i] * g[i]; w[i] -= lr * (m[i] / c1) / (Math.sqrt(v[i] / c2) + 1e-8) + lr * WD * 10 * w[i]; }
  }
  let l = 0; for (const [, y, x] of val) { const p = forward(x); l -= y ? Math.log(p + 1e-9) : Math.log(1 - p + 1e-9); } l /= val.length;
  if (l < best) { best = l; bestW = w.slice(); }
  console.log('epoch', ep, 'train', loss(train.slice(0, 5000)), 'val', loss(val));
}
fs.writeFileSync(out, JSON.stringify({ n, H, w: Array.from(bestW, x => Math.round(x * 1000) / 1000) }));
console.log('samples', rows.length, 'best val', best.toFixed(4), '->', out);
