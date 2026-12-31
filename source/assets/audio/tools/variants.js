// Variants of the Rift theme per layer, biome flavours for calm, and short stingers.
// Registered into music.js PIECES; render with: node music.js [name ...] ; stingers: node stingers.js
'use strict';
module.exports = function (PIECES, H) {
  const { THEME, HARM, BRIDGE, root, fifth, bassline, voice, note } = H;
  const tr = (c, n) => H.transpose(c, n);
  const shift = (line, n) => line.map(x => [note(x[0]) + n, x[1]]);
  // theme variations
  const slow = (i) => THEME[i].map(x => [x[0], x[1] * 2]);              // augmented: one theme bar over two bars
  const AUG = (S, inst, bar, i, vel, t, o) => S.mel(inst, bar, slow(i), vel, t, o);   // mel() simply runs on into the next bar
  const DANCE = [ // theme as a lilting folk tune
    [['A4', .5], ['D5', .5], ['A5', 1], ['G5', .5], ['F5', .5], ['G5', .5], ['A5', .5]], [['G5', 1], ['F5', .5], ['E5', .5], ['D5', 1], ['B4', 1]],
    [['C5', .5], ['E5', .5], ['G5', 1], ['F5', .5], ['E5', .5], ['D5', .5], ['C5', .5]], [['D5', 1.5], ['E5', .5], ['A4', 2]]];
  const bars = (prog, f) => prog.forEach((c, bar) => f(c, bar));
  const piece = (name, o, prog, fn) => { PIECES[name] = Object.assign({ bars: prog.length, prog, fn(S) { fn(S, prog); } }, o); };

  /* ---------------- calm */
  // F major side of the theme: flowing triplet harp, celli sing the falling answer, clarinet replies
  piece('calm2', { bpm: 84, lufs: -20.5, kbps: 52 }, ['F', 'C', 'Dm', 'Bb', 'F', 'Am', 'Bb', 'C', 'Gm', 'Dm', 'Bb', 'A'], (S, prog) => {
    bars(prog, (c, bar) => {
      bassline(S, bar, c, 4, 0.42); S.pad('violas', bar, c, 4.1, 0.34, 53, { att: 0.7 });
      S.harp(bar, c, 0.4, [0, 2, 4, 1, 3, 5, 2, 4, 6, 5, 4, 2]);
    });
    [0, 1, 2, 3].forEach(i => S.mel('celli', i, shift(THEME[[1, 3, 0, 1][i]], i < 2 ? 0 : -2), 0.55, -12));
    S.mel('clarinet', 4, [['C5', 1.5], ['A4', .5], ['F4', 2]], 0.55); S.mel('clarinet', 5, [['E5', 2], ['C5', 2]], 0.5); S.mel('flute', 6, [['D5', 1], ['F5', 1], ['Bb5', 2]], 0.42); S.mel('flute', 7, [['G5', 3], ['E5', 1]], 0.4);
    S.pad('violins', 8, 'Gm', 4.1, 0.3, 67, { att: 0.9, gain: 0.55 }); S.mel('horn', 8, [['D5', 2], ['Bb4', 2]], 0.45, -12); S.mel('horn', 9, [['A4', 4]], 0.45, -12);
    S.mel('oboe', 10, [['D5', 1.5], ['C5', .5], ['Bb4', 2]], 0.45); S.mel('oboe', 11, [['C#5', 2], ['E5', 2]], 0.45);
  });
  // G minor, slower and sparse: the theme a fourth up on solo oboe over plucked strings
  piece('calm3', { bpm: 68, lufs: -20.5, kbps: 52 }, ['Gm', 'Eb', 'Bb', 'F', 'Gm', 'Cm', 'Eb', 'D', 'Cm', 'Gm', 'Bb', 'A'], (S, prog) => {
    bars(prog, (c, bar) => {
      bassline(S, bar, c, 4, 0.4); S.pad('celli', bar, c, 4.1, 0.3, 45, { att: 0.9 });
      const v = voice(c, 55); [0, 1.5, 2.5, 3].forEach((x, i) => S.n('vpizz', v[[0, 2, 1, 2][i]], bar, x, 0.6, 0.34));
      if (bar % 2 === 0) S.harp(bar, c, 0.36, [0, -1, -1, 2, -1, -1, 4, -1]);
    });
    [0, 1, 2, 3].forEach(i => S.mel('oboe', i, THEME[i], i ? 0.46 : 0.5, 5));
    [4, 5].forEach(i => S.mel('flute', i, shift(BRIDGE[i - 4], 2), 0.45)); S.mel('clarinet', 6, [['Eb4', 2], ['G4', 2]], 0.5); S.mel('clarinet', 7, [['F#4', 4]], 0.45);
    AUG(S, 'violins', 8, 1, 0.38, 0); S.mel('horn', 10, [['F4', 4]], 0.4, -12); S.mel('horn', 11, [['E4', 4]], 0.4, -12);
  });
  /* ---------------- biome flavours of calm */
  // Magical highland: choir, celesta (soft glockenspiel), harp harmonics, floating flute
  piece('calm_highland', { bpm: 66, lufs: -20.5, kbps: 56 }, ['Dm', 'G', 'Dm', 'C', 'Bb', 'F', 'Gm', 'A', 'Bb', 'C', 'Dm', 'Dm'], (S, prog) => {
    bars(prog, (c, bar) => {
      S.pad('choir', bar, c, 4.15, 0.46, 57, { att: 0.9 }); S.n('basses', root(c, 28), bar, 0, 4, 0.34);
      S.harp(bar, c, 0.34, bar % 2 ? [-1, 6, -1, 5, -1, 4, -1, 2] : [0, -1, 2, -1, 4, -1, 6, -1], 62);
      const v = voice(c, 74); [1, 1.5, 3].forEach((x, i) => S.n('glock', v[(i + bar) % 3], bar, x, 1.5, 0.26, { lp: 5200, att: 0.006 }));
    });
    [0, 1, 2, 3].forEach(i => S.mel('glock', i * 2, slow([0, 1, 4, 3][i]), 0.4, 12, { lp: 5600 }));
    S.mel('flute', 4, BRIDGE[4], 0.42); S.mel('flute', 5, BRIDGE[5], 0.4); S.mel('flute', 8, [['D5', 2], ['F5', 2]], 0.42); S.mel('flute', 9, [['E5', 4]], 0.4);
    S.pad('violins', 10, 'Dm', 8, 0.26, 69, { att: 2, gain: 0.5, swell: [0.6, 1] }); S.n('tri', 'hit1', 0, 0, 1, 0.3); S.n('tri', 'hit1', 6, 0, 1, 0.25);
  });
  // Sea cliffs: broad strings and horns, every two bars swell like a wave with a cymbal wash
  piece('calm_cliffs', { bpm: 70, lufs: -20.5, kbps: 56 }, ['Bb', 'F', 'Gm', 'Dm', 'Bb', 'F', 'C', 'C', 'Gm', 'Bb', 'Dm', 'A'], (S, prog) => {
    bars(prog, (c, bar) => {
      const wave = bar % 2 ? { swell: [1.15, 0.45], att: 0.2 } : { swell: [0.3, 1.15], att: 1.1 };
      S.pad('violins', bar, c, 4.15, 0.42, 62, Object.assign({ gain: 0.65 }, wave)); S.pad('violas', bar, c, 4.15, 0.46, 53, wave); S.pad('celli', bar, c, 4.15, 0.5, 43, wave);
      S.n('basses', root(c, 28), bar, 0, 4, 0.5);
      for (let i = 0; i < 8; i++) S.n('harp', voice(c, 50)[[0, 1, 2, 1][i % 4]] + (i > 3 ? 12 : 0), bar, i / 2, 1, 0.22);
      if (bar % 4 === 0) { S.n('cymbal', 'swell1', bar, 1, 4, 0.22); S.n('timproll', 'D3', bar, 2, 2, 0.28, { swell: [0.2, 1] }); }
    });
    [0, 1, 2, 3].forEach(i => AUG(S, 'horn', i * 2, i, i === 2 ? 0.62 : 0.54, -12, { att: 0.2 }));
    S.mel('violins', 8, BRIDGE[6], 0.45, 0, { gain: 0.7 }); S.mel('violins', 9, BRIDGE[4], 0.45, 0, { gain: 0.7 });
  });
  // Ruin valley: woodwinds, plucked bass, frame-drum-like percussion, dorian lilt
  piece('calm_valley', { bpm: 92, lufs: -20.5, kbps: 56 }, ['Dm', 'G', 'C', 'Am', 'Dm', 'G', 'C', 'Am', 'F', 'C', 'G', 'Am', 'Dm', 'G', 'C', 'A'], (S, prog) => {
    bars(prog, (c, bar) => {
      [0, 1.5, 2.5].forEach((x, i) => S.n('cpizz', (i === 1 ? fifth : root)(c, 38), bar, x, 0.5, i ? 0.42 : 0.55));
      voice(c, 55).forEach(p => [1, 3].forEach(x => S.n('vpizz', p, bar, x, 0.4, 0.24)));
      S.n('taiko', 'F3', bar, 0, 0.4, 0.22); S.n('taiko', 'F3', bar, 2.5, 0.3, 0.14);
      [0.5, 1.5, 2, 3, 3.5].forEach(x => S.n('wood', x % 1 ? 'hit1' : 'hit2', bar, x, 0.2, 0.17));
      if (bar % 4 === 0) S.n('tri', 'hit1', bar, 0, 1, 0.22);
    });
    [0, 1, 2, 3].forEach(i => S.mel('flute', i, DANCE[i], 0.5));
    [4, 5, 6, 7].forEach(i => { S.mel('clarinet', i, DANCE[i - 4], 0.5, -12); if (i % 2) S.mel('flute', i, [['A5', 1], ['F5', 1], ['E5', 2]], 0.3); });
    [['A4', 'C5', 'F5'], ['G4', 'C5', 'E5'], ['B4', 'D5', 'G5'], ['A4', 'C5', 'E5']].forEach((v, i) => S.mel('oboe', 8 + i, [[v[2], 1.5], [v[1], .5], [v[0], 1], [v[1], 1]], 0.42));
    [12, 13, 14].forEach(i => { S.mel('flute', i, DANCE[i - 12], 0.5); S.mel('clarinet', i, DANCE[i - 12], 0.4, -12); }); S.mel('oboe', 15, [['C#5', 2], ['E5', 2]], 0.45);
  });

  /* ---------------- tension */
  // A minor, 3+3+2 pizzicato, low clarinet asks with the theme head
  piece('tension2', { bpm: 104, lufs: -19.5, kbps: 52 }, ['Am', 'Am', 'F', 'G', 'Am', 'C', 'Dm', 'E', 'Am', 'F', 'Dm', 'E'], (S, prog) => {
    bars(prog, (c, bar) => {
      const v = voice(c, 50); [0, .75, 1.5, 2, 2.75, 3.5].forEach((x, i) => S.n('cpizz', [v[0], v[1], v[2]][i % 3] - 12, bar, x, 0.4, i % 3 ? 0.45 : 0.7));
      S.n('basses', root(c, 28), bar, 0, 3.8, 0.52); S.pad('violas', bar, c, 4, 0.34, 52, { swell: [0.5, 1.1] });
      [0, 1.5, 3].forEach(x => S.n('wood', 'hit1', bar, x, 0.2, 0.24)); S.n('timp', 'D3', bar, 0, 0.5, 0.34, { rate: 0.75 });
      if (bar >= 8) for (let i = 0; i < 8; i++) S.n('spic', root(c, 45), bar, i / 2, 0.3, i % 4 ? 0.4 : 0.62);
      if (bar % 4 === 3) S.n('timproll', 'D3', bar, 2, 2, 0.5, { swell: [0.2, 1] });
    });
    S.mel('clarinet', 0, THEME[0], 0.6, -5); S.mel('clarinet', 2, THEME[1], 0.55, -5); S.mel('oboe', 4, THEME[4], 0.5, -5); S.mel('oboe', 6, THEME[5], 0.5, -7);
    [8, 9, 10, 11].forEach((b, i) => { S.n('horn', [57, 57, 62, 64][i], b, 0, 3.8, 0.55, { swell: [0.3, 1], att: 0.6 }); }); S.mel('violins', 11, [['G#5', 4]], 0.45, 0, { gain: 0.6, swell: [0.4, 1.2] });
    S.n('cymbal', 'swell2', 11, 0, 4, 0.45);
  });
  // G minor, heartbeat: soft running violins, timpani pulse, distant horn calls
  piece('tension3', { bpm: 90, lufs: -19.5, kbps: 52 }, ['Gm', 'Gm', 'Eb', 'D', 'Gm', 'Bb', 'Cm', 'D', 'Eb', 'F', 'Cm', 'D'], (S, prog) => {
    bars(prog, (c, bar) => {
      const v = voice(c, 67); for (let i = 0; i < 16; i++) S.n('violins', v[[0, 1, 0, 2][i % 4]], bar, i / 4, 0.18, i % 4 ? 0.22 : 0.34, { att: 0.02, rel: 0.1, gain: 0.7 });
      [0, .5, 2, 2.5].forEach((x, i) => S.n('timp', 'D3', bar, x, 0.4, i % 2 ? 0.2 : 0.42));
      S.n('basses', root(c, 28), bar, 0, 3.9, 0.55); S.pad('celli', bar, c, 4, 0.42, 43, { swell: [0.6, 1.1] });
    });
    [0, 2, 4, 6].forEach((b, i) => S.mel('horn', b, [[['D4', .75], ['G4', .25], ['D5', 3]], [['Eb4', 1], ['G4', 3]], [['D4', .75], ['G4', .25], ['F5', 3]], [['C5', 2], ['A4', 2]]][i], 0.52, -12, { att: 0.12 }));
    [8, 9].forEach((b, i) => S.mel('celli', b, THEME[i], 0.6, -7)); S.pad('choir', 10, 'Cm', 4, 0.4, 55, { att: 1 }); S.pad('choir', 11, 'D', 4, 0.5, 55, { swell: [0.6, 1.2] });
    S.n('timproll', 'D3', 11, 1, 3, 0.55, { swell: [0.2, 1] });
  });

  /* ---------------- combat */
  // E minor, faster, 3+3+2 war drums, theme in trombones, trumpet counter line
  piece('combat2', { bpm: 136, lufs: -18.5, kbps: 60 }, HARM.concat(HARM).map(c => tr(c, 2)), (S, prog) => {
    bars(prog, (c, bar) => {
      const k = bar % 8, lo = root(c, 38), f = fifth(c, 38), hi = bar >= 8;
      for (let i = 0; i < 16; i++) S.n('spic', i % 8 === 3 || i % 8 === 6 ? f : i % 4 === 2 ? lo + 12 : lo, bar, i / 4, 0.22, [0, 3, 6].includes(i % 8) ? 0.85 : 0.4);
      [0, .75, 1.5, 2, 2.75, 3.5].forEach((x, i) => S.n('taiko', i % 3 ? 'C3' : 'A2', bar, x, 0.4, i % 3 ? 0.55 : 0.92));
      S.n('snare', 'hit1', bar, 1, 0.2, 0.5); S.n('snare', 'hit2', bar, 3, 0.2, 0.62); S.n('basses', root(c, 28), bar, 0, 3.8, 0.75); S.n('tuba', root(c, 29), bar, 0, 1.5, 0.55);
      S.mel('trombone', bar, THEME[k], 0.9, 2 - 12, { att: 0.02 });
      if (hi) { S.mel('horn', bar, THEME[k], 0.85, 2 - 12, { att: 0.03 }); S.mel('violins', bar, shift(BRIDGE[k], 2), 0.8, 12, { gain: 0.75 }); S.pad('choir', bar, c, 4, 0.55, 55, { att: 0.25 }); }
      else { [0, 1.5, 3].forEach(x => voice(c, 52).forEach(p => S.n('horn', p, bar, x, 0.35, 0.55, { att: 0.02, rel: 0.15 }))); if (k >= 4) S.mel('trumpet', bar, shift(BRIDGE[k], 2), 0.6, 0, { att: 0.02 }); }
      if (k === 0) { S.n('cymbal', 'crash1', bar, 0, 2, 0.55); S.n('bassdrum', 'hit1', bar, 0, 1, 0.8); }
      if (k === 7) S.n('timproll', 'D3', bar, 2, 2, 0.75, { swell: [0.3, 1] }); else S.n('timp', 'D3', bar, 0, 0.5, 0.65);
    });
  });
  // D minor half-time: heavy, celli and horns chop the theme into short calls, choir underneath
  piece('combat3', { bpm: 116, lufs: -18.5, kbps: 60 }, ['Dm', 'Dm', 'Bb', 'C', 'Gm', 'Gm', 'Bb', 'A', 'Dm', 'F', 'Gm', 'A'], (S, prog) => {
    bars(prog, (c, bar) => {
      const lo = root(c, 38), v = voice(c, 57);
      for (let i = 0; i < 12; i++) S.n('spic', [lo, lo, lo + 12][i % 3], bar, i / 3, 0.25, i % 3 ? 0.45 : 0.85);
      S.n('taiko', 'A2', bar, 0, 0.8, 0.95); S.n('taiko', 'A2', bar, 2, 0.8, 0.8); [1.333, 1.667, 3.333, 3.667].forEach(x => S.n('taiko', 'C3', bar, x, 0.3, 0.45));
      S.n('bassdrum', 'hit1', bar, 0, 1, 0.55); S.n('snare', 'hit2', bar, 2, 0.2, 0.6);
      S.n('basses', root(c, 28), bar, 0, 3.9, 0.75); S.n('tuba', root(c, 29), bar, 0, 2, 0.6); S.pad('choir', bar, c, 4, 0.5, 52, { att: 0.3 });
      const call = [[v[0], 2 / 3], [v[0], 1 / 3], [v[2], 1], [v[1], 2 / 3], [v[2], 1 / 3], [v[0] + 12, 1]];
      if (bar < 8) { S.mel(bar % 2 ? 'horn' : 'celli', bar, call, 0.85, bar % 2 ? 0 : -12, { att: 0.02 }); if (bar >= 4) v.forEach(p => S.n('trombone', p - 12, bar, 2, 0.5, 0.7)); }
      else { const k = [0, 1, 4, 6][bar - 8]; S.mel('horn', bar, THEME[k], 0.95, -12, { att: 0.03 }); S.mel('trumpet', bar, THEME[k], 0.62, 0, { att: 0.02 }); S.mel('violins', bar, call, 0.6, 12, { gain: 0.55, att: 0.02 }); }
      if (bar % 4 === 0) S.n('cymbal', 'crash2', bar, 0, 2, 0.5);
      if (bar % 4 === 3) S.n('timproll', 'D3', bar, 2, 2, 0.75, { swell: [0.3, 1] }); else S.n('timp', 'D3', bar, 0, 0.5, 0.65);
    });
  });

  /* ---------------- high stakes */
  // F minor, relentless: choir carries the augmented theme, trumpets stab
  piece('stakes2', { bpm: 148, lufs: -18.5, kbps: 60 }, ['Fm', 'Db', 'Ab', 'Eb', 'Fm', 'Db', 'C', 'Fm', 'Bbm', 'Fm', 'Db', 'C', 'Bbm', 'Ab', 'Db', 'C'], (S, prog) => {
    bars(prog, (c, bar) => {
      for (let i = 0; i < 8; i++) S.n('spic', i % 2 ? root(c, 50) : root(c, 38), bar, i / 2, 0.4, i % 2 ? 0.55 : 0.85);
      const v = voice(c, 62); for (let i = 0; i < 16; i++) S.n('violins', v[[2, 1, 0, 1][i % 4]] + 12, bar, i / 4, 0.16, i % 4 ? 0.26 : 0.45, { att: 0.01, rel: 0.08, gain: 0.55 });
      for (let i = 0; i < 8; i++) S.n('taiko', i % 2 ? 'C3' : 'A2', bar, i / 2, 0.3, [0.95, 0.4, 0.5, 0.85, 0.4, 0.8, 0.5, 0.6][i]);
      S.n('basses', root(c, 28), bar, 0, 3.9, 0.8); S.n('tuba', root(c, 29), bar, 0, 3, 0.55); S.pad('trombone', bar, c, 3.8, 0.5, 45);
      [1.5, 3.5].forEach(x => S.n('trumpet', v[2], bar, x, 0.3, 0.5, { att: 0.01 }));
      if (bar % 4 === 0) { S.n('cymbal', 'crash2', bar, 0, 2, 0.55); S.n('bassdrum', 'hit2', bar, 0, 1, 0.8); }
      if (bar % 4 === 3) S.n('timproll', 'D3', bar, 2, 2, 0.7, { swell: [0.3, 1] }); else S.n('timp', 'D3', bar, 0, 0.5, 0.7);
    });
    [0, 1, 2, 3].forEach(i => AUG(S, 'choir', i * 2, i, 0.85, 3 - 12, { att: 0.15, gain: 1.4 }));
    for (let k = 0; k < 8; k++) { S.mel('horn', 8 + k, THEME[k], 0.9, 3 - 12, { att: 0.03 }); if (k >= 4) S.mel('trumpet', 8 + k, THEME[k], 0.7, 3 - 12, { att: 0.02 }); }
  });
  // D minor that lifts a whole step into E minor halfway
  const P3 = HARM.concat(HARM.map(c => tr(c, 2)));
  piece('stakes3', { bpm: 132, lufs: -18.5, kbps: 60 }, P3, (S, prog) => {
    bars(prog, (c, bar) => {
      const k = bar % 8, up = bar >= 8 ? 2 : 0;
      for (let i = 0; i < 16; i++) S.n('spic', root(c, 38) + (i % 4 === 2 ? 12 : 0), bar, i / 4, 0.2, i % 4 === 0 ? 0.82 : 0.42);
      [0, 1, 1.75, 2, 3, 3.5].forEach((x, i) => S.n('taiko', i % 2 ? 'C3' : 'A2', bar, x, 0.4, x % 1 ? 0.5 : 0.85));
      S.n('snare', 'hit1', bar, 1, 0.2, 0.55); S.n('snare', 'hit2', bar, 3, 0.2, 0.6);
      S.pad('choir', bar, c, 4, 0.65, 55, { att: 0.2 }); S.n('basses', root(c, 28), bar, 0, 3.9, 0.8);
      S.mel('violins', bar, shift(BRIDGE[k], up), 0.85, up ? 12 : 0, { gain: 0.7 });
      S.mel('horn', bar, up ? THEME[k] : shift(BRIDGE[k], 0), 0.9, up - 12, { att: 0.04 });
      if (up) S.mel('trumpet', bar, THEME[k], 0.78, up, { att: 0.02 }); else [0, 1.5, 3].forEach(x => S.n('trombone', root(c, 45), bar, x, 0.4, 0.75));
      if (k === 0) { S.n('cymbal', 'crash1', bar, 0, 2, 0.6); S.n('bassdrum', 'hit2', bar, 0, 1, 0.8); }
      if (k === 7) { S.n('timproll', 'D3', bar, 1, 3, 0.8, { swell: [0.3, 1] }); S.n('cymbal', 'swell1', bar, 1, 3, 0.45); } else S.n('timp', 'D3', bar, 0, 0.5, 0.7);
    });
  });
};
