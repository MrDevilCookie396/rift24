# Audio tools

`fetch-samples.sh` (once) -> `node music.js [name ...]` -> `node stingers.js` -> `node sfx.js` -> `node pack.js` (writes src/audio.data.js). Licences: docs/CREDITS.md.

- `music.js`: original loops + score helpers. `variants.js`: further variants per layer and the biome flavours of calm. A piece's `prog` (one chord per bar) is exported as `roots`, which the runtime uses to transpose stingers.
- New variant: add a `piece()` in variants.js and list its name in `POOL` (or `BIOME`) in src/audio.js.
- `stingers.js`: write on D with open fifths/octaves only (they are pitched to the current chord root).
- Size: src/audio.data.js is about 7.07 MB, the limit is about 7 MB. To add music, lower a bitrate or shorten a loop first.
