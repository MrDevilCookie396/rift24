// Bundles r3/*.js (+ three) into src/r3.bundle.js (IIFE, window.RB.R3). Run: node r3/build-r3.js
const path = require('path'), fs = require('fs'), esbuild = require('esbuild');
const out = path.join(__dirname, '../src/r3.bundle.js');
esbuild.buildSync({ entryPoints: [path.join(__dirname, 'index.js')], bundle: true, format: 'iife', minify: !process.env.R3_DEV, target: 'es2019', outfile: out, legalComments: 'none',
  banner: { js: '/* RB.R3 (generated from r3/ by r3/build-r3.js - do not edit). Includes three.js (MIT, (c) three.js authors). */\nif (typeof window !== "undefined" && typeof document !== "undefined") {' }, footer: { js: '}' } });
console.log('src/r3.bundle.js', (fs.statSync(out).size / 1024).toFixed(0), 'KB');
