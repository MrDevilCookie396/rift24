// Packt die Quaternius-Monster-glTFs (CC0) + Atlas zu einem kompakten JS-Objekt (siehe build.js / src/models.data.js)
const fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, '..', 'assets', 'monsters');
const NAMES = ['Cat', 'Dog', 'PinkBlob', 'GreenBlob', 'Mushnub', 'Chicken', 'Birb', 'Pigeon'];
function pack() {
  const models = {};
  for (const n of NAMES) {
    const f = path.join(DIR, n + '.gltf'); if (!fs.existsSync(f)) continue;
    const g = JSON.parse(fs.readFileSync(f, 'utf8'));
    // nur noetige Teile behalten (Material/Textur/Bild/Sampler/Szene-Extras entfallen; Atlas wird einmal global eingebettet)
    const o = { nodes: g.nodes, skins: g.skins, meshes: g.meshes, animations: g.animations, accessors: g.accessors, bufferViews: g.bufferViews, buffers: g.buffers, scene: g.scene, scenes: g.scenes };
    // Zahlen kuerzen (Rest-Posen: Float-Rauschen)
    models[n] = JSON.parse(JSON.stringify(o, (k, v) => typeof v === 'number' && !Number.isInteger(v) ? +v.toPrecision(7) : v));
  }
  const af = path.join(DIR, 'Atlas_Monsters.png');
  const atlas = fs.existsSync(af) ? 'data:image/png;base64,' + fs.readFileSync(af).toString('base64') : null;
  return { atlas, models };
}
module.exports = { pack, NAMES };
