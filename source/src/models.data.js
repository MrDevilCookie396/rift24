// Platzhalter: build.js ersetzt /*@MODELS@*/ durch {atlas, models:{Cat:<glTF-JSON mit base64-Buffer>,...}} (tools/models-pack.js).
(function (root) { const RB = root.RB = root.RB || {}; RB.ModelData = /*@MODELS@*/null; })(typeof window !== 'undefined' ? window : globalThis);
