// Copies the game (same file as the APK asset) into the desktop app and takes over the APK version number.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..');
fs.copyFileSync(path.join(root, 'app/src/main/assets/index.html'), path.join(__dirname, '../app/index.html'));
const m = /versionName\s+"(\d+)(?:\.(\d+))?(?:\.(\d+))?"/.exec(fs.readFileSync(path.join(root, 'app/build.gradle'), 'utf8'));
if (m) {
  const file = path.join(__dirname, '../package.json'), pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
  const v = [m[1], m[2] || 0, m[3] || 0].join('.');
  if (pkg.version !== v) { pkg.version = v; fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n'); }
}
