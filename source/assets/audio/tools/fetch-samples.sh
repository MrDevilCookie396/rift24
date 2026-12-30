#!/bin/sh
# Downloads the source samples (not committed) into $SAMPLES (default /tmp/sf). Licences: docs/CREDITS.md
set -e
D=${SAMPLES:-/tmp/sf}; mkdir -p "$D/pkg" "$D/x" "$D/fluid"; cd "$D/pkg"
for p in tiny-orchestra@0.2.0 @minicut/music-samples-1@1.0.0 @minicut/music-samples-2@1.0.0; do npm pack "$p"; done
for f in *.tgz; do mkdir -p "$D/x/${f%.tgz}"; tar xzf "$f" -C "$D/x/${f%.tgz}"; done
for i in choir_aahs taiko_drum; do curl -sf -o "$D/fluid/$i.js" "https://raw.githubusercontent.com/gleitz/midi-js-soundfonts/gh-pages/FluidR3_GM/$i-mp3.js"; done
