
## Audio (music and sound effects)

Music and effects are original compositions / designs for this project, rendered offline by `assets/audio/tools/` into `assets/audio/ogg/` and inlined as `src/audio.data.js`. No third-party melodies are quoted. All loop variants, biome flavours and stingers are original arrangements of the same theme and use only the samples below (the "celesta" colour is the VSCO glockenspiel, softened).

| Instruments | Source | Licence |
|---|---|---|
| Violin section, cello section (sustain and spiccato), French horn, tenor trombone | VSCO 2 Community Edition, Versilian Studios / Samuel Gossner and contributors (https://github.com/sgossner/VSCO-2-CE), taken from npm `@minicut/music-samples-1` / `-2` 1.0.0 | CC0 1.0 |
| Violas, basses, violin and cello pizzicato, harp, flute, oboe, clarinet, trumpet, tuba, timpani (hits and rolls), glockenspiel, cymbals, bass drum, snare, triangle, woodblock/claves | VSCO 2 CE, edited excerpts from npm `tiny-orchestra` 0.2.0 | CC0 1.0 |
| Choir "aahs", taiko | FluidR3 GM soundfont by Frank Wen, as rendered in gleitz/midi-js-soundfonts (https://github.com/gleitz/midi-js-soundfonts), stated there as CC BY 3.0 | CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/) |

Changes made: trimmed, level-matched, looped, pitch-shifted, filtered, mixed with a generated reverb and synthesized layers.
Reverb impulse, paper/whoosh/thud/shimmer synthesis, critter voices and ambience are generated in code.

Rebuild: `cd assets/audio/tools && sh fetch-samples.sh && node music.js && node stingers.js && node sfx.js && node pack.js`

## R3 renderer (src/r3.bundle.js)
- **three.js** 0.188.0 – MIT, © 2010–2026 three.js authors (https://threejs.org). Bundled (tree-shaken) including the addons EffectComposer, RenderPass, ShaderPass, UnrealBloomPass and BufferGeometryUtils.
- **esbuild** 0.28.2 – MIT (build tool only, not shipped).
- All R3 textures, models and shaders (terrain, stone, water, sky, vegetation, card frames) are generated procedurally by the code in `r3/`; no third-party images, models or HDRIs are used.
- R3 creatures and wildlife (`r3/creatures*.js`: Glimfox, Wisplet, Puffkin, Snipsy, Mosshop, Bloop, butterflies, birds, fish) are original designs of this project, modelled and animated in code; no third-party models or textures.
- Card images are loaded at runtime from Riot's image server, as in Classic; none are shipped.
